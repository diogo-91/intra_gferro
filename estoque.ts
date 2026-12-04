// Dashboard > Estoque (servidor): o almoxarifado do app irmão "GFERO - APONTAMENTO PRODUCAO" (server/almoxarifado.js),
// SOMENTE LEITURA. Entradas, retiradas e contagens continuam sendo feitas lá, pelo responsável (com o crachá de quem pegou).
// As rotas /api/almox do app exigem a senha do almoxarifado (cabeçalho X-Almox-Senha): ela vem do ambiente da intranet,
// em APONTAMENTO_ALMOX_SENHA (a mesma ALMOX_SENHA do app). Guardado por 1 minuto para não repetir a consulta a cada clique.

import type { MovimentoEstoque, PainelEstoque } from './src/estoque';

const TIMEOUT_MS = 20_000;
const VALIDO_POR_MS = 60_000;
const ENTRADAS = new Set(['ENTRADA', 'DEVOLUCAO']);
const SAIDAS = new Set(['RETIRADA', 'PERDA']);

function baseUrl(): string {
  const url = (process.env.APONTAMENTO_BASE_URL || '').replace(/\/+$/, '');
  if (!url) throw Object.assign(new Error('APONTAMENTO_BASE_URL não configurado na intranet.'), { status: 503 });
  return url;
}

async function lerAlmox(caminho: string): Promise<any> {
  const senha = process.env.APONTAMENTO_ALMOX_SENHA?.trim();
  if (!senha) {
    throw Object.assign(new Error('O estoque vem do Almoxarifado do app de Apontamento de Produção, que pede a senha do almoxarifado. Para a intranet ler, cadastre no EasyPanel, no serviço da intranet, a variável APONTAMENTO_ALMOX_SENHA com a mesma senha do ALMOX_SENHA do app de Apontamento, e implante de novo.'), { status: 503 });
  }
  const resposta = await fetch(`${baseUrl()}${caminho}`, { headers: { 'X-Almox-Senha': senha, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (resposta.status === 401) {
    throw Object.assign(new Error('A senha do almoxarifado cadastrada na intranet (APONTAMENTO_ALMOX_SENHA) não confere com a do app de Apontamento de Produção (ALMOX_SENHA). Corrija no EasyPanel e implante de novo.'), { status: 502 });
  }
  if (!resposta.ok) throw Object.assign(new Error(`O app de Apontamento respondeu ${resposta.status} em ${caminho}.`), { status: 502 });
  return resposta.json();
}

const chaveDoDia = (data: Date) => data.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

const cache = new Map<number, { em: number; dado: PainelEstoque }>();
const emAndamento = new Map<number, Promise<PainelEstoque>>();

async function montar(dias: number): Promise<PainelEstoque> {
  const hoje = new Date();
  const inicio = chaveDoDia(new Date(hoje.getTime() - (dias - 1) * 86_400_000));
  const [{ categorias, itens }, alertas, movimentos] = await Promise.all([
    lerAlmox('/api/almox/itens'),
    lerAlmox('/api/almox/alertas'),
    lerAlmox(`/api/almox/movimentos?inicio=${inicio}`),
  ]);

  // Movimentos que contam (nem estornados nem o próprio estorno), por dia (no fuso de Brasília).
  const porDia = new Map<string, { entradas: number; saidas: number; ajustes: number }>();
  for (let d = 0; d < dias; d++) porDia.set(chaveDoDia(new Date(hoje.getTime() - (dias - 1 - d) * 86_400_000)), { entradas: 0, saidas: 0, ajustes: 0 });
  const validos = (movimentos as any[]).filter((m) => !m.estornadoPor && m.tipo !== 'ESTORNO');
  for (const m of validos) {
    const dia = porDia.get(chaveDoDia(new Date(m.em)));
    if (!dia) continue;
    if (ENTRADAS.has(m.tipo)) dia.entradas += 1;
    else if (SAIDAS.has(m.tipo)) dia.saidas += 1;
    else if (m.tipo === 'AJUSTE') dia.ajustes += 1;
  }

  const ultimos: MovimentoEstoque[] = validos.slice(0, 40).map((m) => ({
    id: String(m.id),
    tipo: String(m.tipo),
    rotulo: String(m.rotulo ?? m.tipo),
    item: String(m.item?.nome ?? '—'),
    codigo: m.item?.codigo ?? null,
    unidade: String(m.item?.unidade ?? ''),
    quantidade: Number(m.quantidade) || 0,
    delta: Number(m.delta) || 0,
    em: String(m.em),
    quem: m.colaborador?.nome ?? m.registradoPor ?? null,
    semSaldo: m.semSaldo === true,
  }));

  return {
    atualizadoEm: hoje.toISOString(),
    dias,
    categorias: Array.isArray(categorias) ? categorias : [],
    itens: (itens as any[]).map((i) => ({
      id: String(i.id),
      codigo: String(i.codigo),
      nome: String(i.nome),
      categoria: String(i.categoria),
      unidade: String(i.unidade),
      prateleira: i.prateleira || '',
      saldo: Number(i.saldo) || 0,
      pontoPedido: i.pontoPedido ?? null,
      minimoOrigem: i.minimoOrigem ?? null,
      consumoDiario: Number(i.consumoDiario) || 0,
      diasRestantes: i.diasRestantes ?? null,
      situacao: i.situacao,
      comprar: Number(i.comprar) || 0,
      parado: i.parado === true,
      ultimoMovimento: i.ultimoMovimento ?? null,
    })),
    alertas: {
      retiradasSemSaldo: (alertas?.retiradasSemSaldo ?? []).map((m: any) => ({
        item: String(m.item?.nome ?? '—'),
        unidade: String(m.item?.unidade ?? ''),
        quantidade: Number(m.quantidade) || 0,
        em: String(m.em),
      })),
    },
    movimentosPorDia: [...porDia].map(([dia, total]) => ({ dia, ...total })),
    ultimosMovimentos: ultimos,
  };
}

/** Painel do estoque com o histórico de movimentos dos últimos `dias` (7 ou 30). */
export async function lerPainelEstoque(dias: number, forcar = false): Promise<PainelEstoque> {
  const guardado = cache.get(dias);
  if (!forcar && guardado && Date.now() - guardado.em < VALIDO_POR_MS) return guardado.dado;
  let leitura = emAndamento.get(dias);
  if (!leitura) {
    leitura = montar(dias)
      .then((dado) => {
        cache.set(dias, { em: Date.now(), dado });
        return dado;
      })
      .finally(() => emAndamento.delete(dias));
    emAndamento.set(dias, leitura);
  }
  return leitura;
}

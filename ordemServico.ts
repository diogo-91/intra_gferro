// Dashboard > Ordem de Serviço: lê o pedido no Nomus, cria a ordem (POST /ordens) e guarda o registro de cada criação.
// A criação não tem volta pela API (não há rota para alterar nem excluir ordem), então o POST nunca é repetido sozinho
// e o registro é gravado antes do envio: se algo cair no meio, fica o rastro para conferir no Nomus.

import { randomUUID } from 'crypto';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { materiaisDoProdutoNaOrdem, numeroNomus, type ItemOS, type MaterialOS, type PedidoOS, type RegistroOS } from './src/ordemServico';

const ID_EMPRESA_GFERRO = 3;
const arquivo = () => process.env.ORDENS_SERVICO_ARQUIVO || path.join(process.cwd(), 'data', 'ordens-servico.json');

export class ErroOrdemServico extends Error {
  constructor(mensagem: string, public status = 400) { super(mensagem); }
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Chamada ao Nomus. Só o 429 (limite de requisições) é repetido: nele o Nomus não processou nada. */
async function nomus(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown): Promise<any> {
  const base = (process.env.NOMUS_BASE_URL || '').replace(/\/+$/, '');
  const chave = process.env.NOMUS_API_KEY || '';
  if (!base || !chave) throw new ErroOrdemServico('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no servidor.', 503);
  for (let tentativa = 1; ; tentativa++) {
    let resposta: Response;
    try {
      resposta = await fetch(base + caminho, {
        method: metodo,
        headers: { Authorization: `Basic ${chave}`, Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (erro: any) {
      throw Object.assign(new ErroOrdemServico('O Nomus não respondeu.', 504), { semResposta: true, causa: erro });
    }
    const texto = await resposta.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* resposta sem JSON */ }
    if (resposta.status === 429 && tentativa < 8) {
      await dormir(((Number(json?.tempoAteLiberar) || 5) + 1) * 1000);
      continue;
    }
    if (!resposta.ok) {
      // O motivo de verdade vem em "erros" (ex.: nome de ordem repetido); a "descricao" só diz que não salvou.
      const erros = (Array.isArray(json?.erros) ? json.erros : []).map((e: any) => e?.mensagem).filter(Boolean).join(' ');
      const motivo = String(erros || json?.descricao || '').slice(0, 200).replace(/\.+$/, '');
      throw Object.assign(new ErroOrdemServico(`O Nomus respondeu ${resposta.status}${motivo ? `: ${motivo}` : ''}.`, 502), { statusNomus: resposta.status });
    }
    return json;
  }
}

const consulta = (caminho: string, query: string) => nomus('GET', `${caminho}?query=${encodeURIComponent(query)}&pagina=1`);

// Cadastro (produto, lista de materiais, roteiro) muda pouco: guarda por 10 minutos.
const memoria = new Map<string, { ate: number; valor: Promise<any> }>();
function lembrar<T>(chave: string, buscar: () => Promise<T>): Promise<T> {
  const guardado = memoria.get(chave);
  if (guardado && guardado.ate > Date.now()) return guardado.valor;
  const valor = buscar();
  memoria.set(chave, { ate: Date.now() + 10 * 60_000, valor });
  valor.catch(() => memoria.delete(chave));
  return valor;
}

const produtoDe = (id: number) => lembrar(`produto:${id}`, () => nomus('GET', `/produtos/${id}`));
const componentesDe = (id: number) => lembrar(`componentes:${id}`, async () => (await consulta('/componentesListaMateriais', `produtoPai.id=${id}`)) as any[]);
// Toda ordem passa por expedição e logística: são os centros de trabalho 7 e 8 do Nomus.
const ETAPAS_OBRIGATORIAS = [['expedição', 7], ['logística', 8]] as const;

export const faltaNoRoteiro = (roteiro: any): string[] => ETAPAS_OBRIGATORIAS
  .filter(([, centro]) => !roteiro?.operacoes?.some((o: any) => Number(o.idCentroTrabalhoPlanejado) === centro))
  .map(([nome]) => nome);

/** Há produto com mais de um roteiro ativo, e um deles só com o corte: vale o primeiro que tenha as etapas obrigatórias. */
export function escolherRoteiro(roteiros: any[]): any {
  const ativos = roteiros.filter((r) => r.ativo !== false);
  return ativos.find((r) => !faltaNoRoteiro(r).length) ?? ativos[0] ?? null;
}

const roteiroDe = (id: number) => lembrar(`roteiro:${id}`, async () => escolherRoteiro((await consulta('/roteirosProduto', `produto.id==${id}`)) as any[]));

/** Lista de materiais padrão até a matéria-prima. Os opcionais (cores de tinta) vêm separados, para escolher um. */
async function materiaisDoProduto(idProduto: number) {
  const materiais = new Map<string, MaterialOS>();
  const opcoes = new Map<string, MaterialOS>();
  let idLista: number | null = null;

  const abrir = async (id: number, multiplicador: number, nivel: number): Promise<void> => {
    for (const c of await componentesDe(id)) {
      if (c.alternativo || c.listaMateriais?.padrao === false || !c.produtoComponente) continue;
      if (nivel === 0 && c.listaMateriais?.id) idLista = c.listaMateriais.id;
      const componente = c.produtoComponente;
      const quantidade = (numeroNomus(c.qtdeNecessaria) / (numeroNomus(c.listaMateriais?.qtdeBase) || 1)) * multiplicador;
      if (componente.produtoFantasma && nivel < 5) { await abrir(componente.id, quantidade, nivel + 1); continue; }
      const destino = c.opcional ? opcoes : materiais;
      const atual = destino.get(componente.codigo);
      if (atual) { if (!c.opcional) atual.porUnidade += quantidade; continue; }
      const unidade = (await produtoDe(componente.id))?.siglaUnidadeMedida ?? '';
      destino.set(componente.codigo, { codigo: String(componente.codigo), descricao: String(componente.descricao ?? ''), unidade, porUnidade: quantidade });
    }
  };
  await abrir(idProduto, 1, 0);
  return { materiais: [...materiais.values()], opcoes: [...opcoes.values()].sort((a, b) => a.descricao.localeCompare(b.descricao)), idLista };
}

// --- Registro ---------------------------------------------------------------------------------------------------

let gravacao: Promise<unknown> = Promise.resolve();

export async function listarRegistros(): Promise<RegistroOS[]> {
  try {
    return JSON.parse(await readFile(arquivo(), 'utf-8'));
  } catch (erro: any) {
    // Arquivo estragado não pode virar "lista vazia": a próxima gravação apagaria o histórico.
    if (erro?.code === 'ENOENT') return [];
    throw new ErroOrdemServico('Não foi possível ler o registro das ordens (data/ordens-servico.json).', 500);
  }
}

function gravarRegistro(registro: RegistroOS): Promise<void> {
  const proxima = gravacao.then(async () => {
    const lista = await listarRegistros();
    const posicao = lista.findIndex((r) => r.id === registro.id);
    if (posicao >= 0) lista[posicao] = registro; else lista.unshift(registro);
    await mkdir(path.dirname(arquivo()), { recursive: true });
    await writeFile(`${arquivo()}.tmp`, JSON.stringify(lista, null, 2), 'utf-8');
    await rename(`${arquivo()}.tmp`, arquivo());
  });
  gravacao = proxima.catch(() => undefined);
  return proxima;
}

// --- Pedido -----------------------------------------------------------------------------------------------------

async function pedidoNoNomus(numero: unknown): Promise<any> {
  const digitos = String(numero ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digitos || digitos.length > 6) throw new ErroOrdemServico('Informe o número do pedido.');
  const codigo = `PD ${digitos.padStart(5, '0')}`;
  const achados = (await consulta('/pedidos', `codigoPedido=="${codigo}"`)) as any[];
  const pedido = achados.find((p) => p.idEmpresa === ID_EMPRESA_GFERRO);
  if (!pedido) throw new ErroOrdemServico(`Pedido ${codigo} não encontrado no Nomus.`, 404);
  return pedido;
}

const dataDe = (texto: unknown) => String(texto ?? '').slice(0, 10);
const nomeDaOrdem = (codigo: string, item: string) => `OS ${codigo} ITEM ${Number(item) || item}`;

/** O que falta receber: soma do saldo das parcelas do pedido (a quitada tem saldo zero); sem nenhuma lançada no Nomus, vale o total do pedido. */
async function aReceberDo(pedido: any): Promise<number> {
  const contas = ((await consulta('/contasReceber', `descricaoLancamento=="*${pedido.codigoPedido}*"`)) as any[] ?? [])
    .filter((c) => c.idEmpresa === ID_EMPRESA_GFERRO && String(c.descricaoLancamento ?? '').includes(`Pedido ${pedido.codigoPedido} -`));
  if (!contas.length) return numeroNomus(pedido.valorTotal);
  const falta = contas.reduce((soma, c) => soma + Math.abs(numeroNomus(c.saldoReceber)), 0);
  return Math.round(falta * 100) / 100;
}

export async function consultarPedido(numero: unknown): Promise<PedidoOS> {
  const pedido = await pedidoNoNomus(numero);
  const codigo: string = pedido.codigoPedido;
  const cliente = await nomus('GET', `/pessoas/${pedido.idPessoaCliente}`);
  const aReceber = await aReceberDo(pedido);

  let aviso: string | null = null;
  let noNomus: any[] = [];
  try {
    noNomus = (await consulta('/ordens', `itensPedido.pedido.id==${pedido.id}`)) as any[];
  } catch {
    aviso = 'Não consegui conferir no Nomus as ordens que este pedido já tem. Confira lá antes de criar.';
  }
  const registros = await listarRegistros();

  const itens: ItemOS[] = [];
  for (const item of pedido.itensPedido ?? []) {
    const produto = await produtoDe(item.idProduto);
    const roteiro = await roteiroDe(item.idProduto);
    const receita = roteiro ? await materiaisDoProduto(item.idProduto) : { materiais: [], opcoes: [] };
    itens.push({
      idItem: item.id,
      item: String(item.item ?? ''),
      produto: produto?.descricao ?? `Produto ${item.idProduto}`,
      quantidade: String(item.quantidade ?? ''),
      unidade: produto?.siglaUnidadeMedida ?? '',
      entrega: dataDe(item.dataEntrega),
      medidas: String(item.informacoesAdicionaisProduto ?? '').trim(),
      bloqueio: roteiro ? null : 'Produto sem roteiro de produção (não é fabricado).',
      etapasFaltando: roteiro ? faltaNoRoteiro(roteiro) : [],
      materiais: materiaisDoProdutoNaOrdem(produto?.descricao ?? '', receita.materiais),
      opcoes: receita.opcoes,
      jaCriadas: [...new Set([
        ...noNomus.filter((o) => o.itensPedido?.some((i: any) => i.idPedido === pedido.id && i.item === item.item)).map((o) => String(o.nome)),
        ...registros.filter((r) => r.idItem === item.id && r.status !== 'erro').map((r) => `${r.nomeOrdem}${r.idOrdem ? ` (nº ${r.idOrdem})` : ' (sem confirmação)'}`),
      ])],
    });
  }
  return {
    codigo,
    cliente: cliente?.nome ?? '',
    cidade: [cliente?.municipio, cliente?.uf].filter(Boolean).join(' - '),
    aReceber,
    itens,
    aviso,
  };
}

// --- Criação ----------------------------------------------------------------------------------------------------

const emCriacao = new Set<number>();

export interface PedidoDeCriacao { numero: unknown; itens: unknown; repetir?: unknown }

export async function criarOrdens(entrada: PedidoDeCriacao, quem: { nome: string; email: string }): Promise<RegistroOS[]> {
  const escolhidos = Array.isArray(entrada?.itens) ? entrada.itens.map((i: any) => ({ idItem: Number(i?.idItem), texto: String(i?.texto ?? '').trim() })) : [];
  if (!escolhidos.length) throw new ErroOrdemServico('Escolha ao menos um item.');
  if (escolhidos.some((i) => !i.texto || i.texto.length > 4000)) throw new ErroOrdemServico('O texto de cada ordem precisa ter de 1 a 4.000 caracteres.');
  if (new Set(escolhidos.map((i) => i.idItem)).size !== escolhidos.length) throw new ErroOrdemServico('Item repetido.');
  if (escolhidos.some((i) => emCriacao.has(i.idItem))) throw new ErroOrdemServico('Já há uma criação em andamento para este item.', 409);
  escolhidos.forEach((i) => emCriacao.add(i.idItem));

  try {
    const pedido = await pedidoNoNomus(entrada.numero);
    const cliente = await nomus('GET', `/pessoas/${pedido.idPessoaCliente}`);
    const anteriores = await listarRegistros();

    // Confere tudo antes do primeiro envio: ordem criada não tem como desfazer pela API.
    const prontos = [];
    for (const escolhido of escolhidos) {
      const item = (pedido.itensPedido ?? []).find((i: any) => i.id === escolhido.idItem);
      if (!item) throw new ErroOrdemServico('Um dos itens não é deste pedido. Busque o pedido de novo.', 409);
      const roteiro = await roteiroDe(item.idProduto);
      if (!roteiro) throw new ErroOrdemServico(`O item ${item.item} não tem roteiro de produção.`);
      if (entrada.repetir !== true && anteriores.some((r) => r.idItem === item.id && r.status !== 'erro')) {
        throw new ErroOrdemServico(`O item ${item.item} já tem ordem criada por esta tela. Marque "criar mesmo assim" para repetir.`, 409);
      }
      const produto = await produtoDe(item.idProduto);
      const { idLista } = await materiaisDoProduto(item.idProduto);
      prontos.push({ item, roteiro, produto, idLista, texto: escolhido.texto.replace(/\r?\n/g, '\r\n') });
    }

    const criados: RegistroOS[] = [];
    for (const { item, roteiro, produto, idLista, texto } of prontos) {
      const nome = nomeDaOrdem(pedido.codigoPedido, item.item);
      const registro: RegistroOS = {
        id: randomUUID(), em: new Date().toISOString(), por: quem.nome, email: quem.email,
        pedido: pedido.codigoPedido, idPedido: pedido.id, idItem: item.id, item: String(item.item ?? ''),
        cliente: cliente?.nome ?? '', produto: produto?.descricao ?? `Produto ${item.idProduto}`,
        quantidade: String(item.quantidade ?? ''), unidade: produto?.siglaUnidadeMedida ?? '', entrega: dataDe(item.dataEntrega),
        nomeOrdem: nome, idOrdem: null, status: 'enviando', erro: null, texto,
      };
      await gravarRegistro(registro);
      try {
        const resposta = await nomus('POST', '/ordens', {
          nome,
          idProduto: item.idProduto,
          quantidade: String(item.quantidade),
          idEmpresa: pedido.idEmpresa,
          dataEntrega: registro.entrega,
          status: 'Liberada',
          prioridade: 1,
          idRoteiroProducao: roteiro.id,
          ...(idLista ? { idListaMateriais: idLista } : {}),
          informacoesAdicionaisProduto: texto,
          observacoes: texto,
        });
        if (!resposta?.id) throw Object.assign(new ErroOrdemServico('O Nomus não devolveu o número da ordem.', 502), { semResposta: true });
        Object.assign(registro, { status: 'criada', idOrdem: Number(resposta.id), nomeOrdem: String(resposta.nome ?? nome) });
      } catch (erro: any) {
        // Sem resposta ou erro do servidor: a ordem pode ter sido criada. Só o 4xx garante que não foi.
        const incerta = erro?.semResposta || !(erro?.statusNomus >= 400 && erro.statusNomus < 500);
        Object.assign(registro, { status: incerta ? 'incerta' : 'erro', erro: String(erro?.message ?? erro).slice(0, 300) });
      }
      await gravarRegistro(registro);
      criados.push(registro);
    }
    return criados;
  } finally {
    escolhidos.forEach((i) => emCriacao.delete(i.idItem));
  }
}

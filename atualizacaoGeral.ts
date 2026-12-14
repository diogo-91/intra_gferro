// Botão "Atualizar tudo" (topo da intranet): força, em segundo plano, a releitura de todas as áreas que a intranet guarda
// (Nomus, apontamento, planilha do SAC e o serviço de Pedidos em aberto) e mostra o andamento de cada uma. Uma rodada por
// vez e com intervalo mínimo entre elas, porque o Nomus limita as requisições. As atualizações automáticas continuam iguais.

import { cancelados } from './cancelados';
import { atualizarComissoesDoMes } from './comissoesFabrica';
import { atualizarEntregas, montarRespostaEntregas } from './entregasPainel';
import { atualizarDadosVendas, atualizarFinanceiroDoMes } from './nomus';
import { atualizarPedidosAbertos, montarRespostaPedidosAbertos } from './pedidosAbertos';
import { atualizarPedidosEmAberto } from './pedidosEmAbertoFiltro';
import { listarPedidosGestao } from './pedidosGestao';
import { atualizarDadosPlanilhaSac } from './sacPlanilha';
import type { AreaAtualizada, RespostaAtualizacaoGeral } from './src/atualizacaoGeral';

const INTERVALO_MINIMO_MS = 5 * 60_000;

export class ErroAtualizacaoGeral extends Error {
  constructor(mensagem: string, public readonly status = 429) {
    super(mensagem);
  }
}

const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Cada área: o que o botão chama. Falha = a função lança (as que só guardam o erro são conferidas aqui). */
const AREAS: Array<{ id: string; nome: string; atualizar: () => Promise<unknown> }> = [
  {
    id: 'pedidos', nome: 'Pedidos (liberados, Formato 2, combinados, problemáticos e mapa)',
    atualizar: async () => {
      await atualizarPedidosAbertos(true);
      const { erroAtualizacao } = await montarRespostaPedidosAbertos();
      if (erroAtualizacao) throw new Error(erroAtualizacao);
    },
  },
  { id: 'pcp', nome: 'Pedidos em aberto (PCP)', atualizar: atualizarPedidosEmAberto },
  { id: 'vendas', nome: 'Vendas do mês, ranking e lojas', atualizar: () => atualizarDadosVendas('mes') },
  { id: 'financeiro', nome: 'Financeiro do mês (contas e DRE)', atualizar: () => atualizarFinanceiroDoMes() },
  { id: 'comissoes', nome: 'Comissões do mês', atualizar: atualizarComissoesDoMes },
  { id: 'cancelados', nome: 'Pedidos cancelados', atualizar: () => cancelados.atualizar() },
  {
    id: 'entregas', nome: 'Entregas',
    atualizar: async () => {
      await atualizarEntregas();
      const { erroAtualizacao } = await montarRespostaEntregas(hoje(), hoje());
      if (erroAtualizacao) throw new Error(erroAtualizacao);
    },
  },
  { id: 'gestao', nome: 'Gestão de pedidos', atualizar: () => listarPedidosGestao(true) },
  {
    id: 'sac', nome: 'SAC (planilha)',
    atualizar: async () => {
      // Se o Google falhar, a leitura devolve o retrato anterior sem erro: confere a idade do que voltou.
      const antes = Date.now();
      const dados = await atualizarDadosPlanilhaSac();
      if (Date.parse(dados.atualizadoEm) < antes - 60_000) throw new Error('Não foi possível ler a planilha do SAC.');
    },
  },
];

let rodada: Omit<RespostaAtualizacaoGeral, 'rodando' | 'podeIniciarEm'> | null = null;
let rodando = false;

export function estadoDaAtualizacaoGeral(): RespostaAtualizacaoGeral {
  const terminadaEm = rodada?.terminadaEm ? Date.parse(rodada.terminadaEm) : 0;
  const liberaEm = terminadaEm + INTERVALO_MINIMO_MS;
  return {
    iniciadaEm: rodada?.iniciadaEm ?? null,
    terminadaEm: rodada?.terminadaEm ?? null,
    por: rodada?.por ?? null,
    areas: rodada?.areas ?? AREAS.map(({ id, nome }): AreaAtualizada => ({ id, nome, situacao: 'aguardando' })),
    rodando,
    podeIniciarEm: !rodando && liberaEm > Date.now() ? new Date(liberaEm).toISOString() : null,
  };
}

/** Começa uma rodada e devolve na hora; se já há uma rodando, devolve o andamento dela. */
export function iniciarAtualizacaoGeral(usuario: string): RespostaAtualizacaoGeral {
  if (rodando) return estadoDaAtualizacaoGeral();
  const { podeIniciarEm } = estadoDaAtualizacaoGeral();
  if (podeIniciarEm) {
    const minutos = Math.max(1, Math.ceil((Date.parse(podeIniciarEm) - Date.now()) / 60_000));
    throw new ErroAtualizacaoGeral(`A última atualização terminou há pouco. Espere ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'} para pedir outra.`);
  }
  rodando = true;
  const areas = AREAS.map(({ id, nome }): AreaAtualizada => ({ id, nome, situacao: 'atualizando' }));
  rodada = { iniciadaEm: new Date().toISOString(), terminadaEm: null, por: usuario, areas };
  console.log(`[atualizacao-geral] iniciada por ${usuario}`);

  void Promise.allSettled(AREAS.map(async (area, i) => {
    try {
      await area.atualizar();
      areas[i] = { ...areas[i], situacao: 'ok', terminadaEm: new Date().toISOString() };
    } catch (erro: any) {
      console.error(`[atualizacao-geral] ${area.id}:`, erro?.message ?? erro);
      areas[i] = { ...areas[i], situacao: 'erro', mensagem: String(erro?.message ?? erro).slice(0, 200), terminadaEm: new Date().toISOString() };
    }
  })).then(() => {
    rodando = false;
    if (rodada) rodada.terminadaEm = new Date().toISOString();
    console.log(`[atualizacao-geral] terminada: ${areas.filter((a) => a.situacao === 'ok').length} de ${areas.length} áreas atualizadas`);
  });

  return estadoDaAtualizacaoGeral();
}

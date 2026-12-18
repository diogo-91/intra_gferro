import type { CardProducao, KanbanProducao } from '../types';
import type { SetorId } from '../programacaoProducao';

// Em que pé cada pedido está na fábrica, pelo quadro do Apontamento. É o que pinta as linhas da Programação e as
// bolinhas da Programação Status.

/** pronto = chegou na expedição; produzindo = começou e ainda não chegou; parado = nada começou. */
export type SituacaoNaFabrica = 'pronto' | 'produzindo' | 'parado';

export interface AndamentoDoPedido {
  situacao: SituacaoNaFabrica;
  /** Setores onde ainda há ordem sem terminar (só para quem está em produção). */
  setores: string[];
  /** Uma bolinha por setor do roteiro (setor fora do roteiro não aparece). Falta se o Apontamento não mandar o roteiro. */
  porSetor?: Partial<Record<SetorId, Bolinha>>;
}

/** ok = apontado; andamento = é onde o pedido está agora; nao = ainda não chegou. */
export type Bolinha = 'ok' | 'andamento' | 'nao';

const SETOR_DA_COLUNA: Record<string, SetorId> = {
  CORTE: 'corte', 'CORTE/DOBRA': 'corte', 'CORTE/FORRO': 'corteForro', PINTURA: 'pintura', COLAGEM: 'colagem', 'EXPEDIÇÃO': 'expedicao', 'LOGÍSTICA': 'logistica',
};

// A coluna é a próxima etapa da ordem: estar na expedição quer dizer que a produção já acabou. Logística vem depois dela.
const chegouNaExpedicao = (c: CardProducao) => c.status === 'CONCLUIDO' || c.coluna === 'EXPEDIÇÃO' || c.coluna === 'LOGÍSTICA';
const comecou = (c: CardProducao) => c.status !== 'AGUARDANDO' || c.etapasConcluidas > 0;

/** Junta as etapas de todas as ordens do pedido: só fica ok o setor que terminou em todas. */
function bolinhasPorSetor(cards: CardProducao[]): Partial<Record<SetorId, Bolinha>> | undefined {
  if (!cards.every((c) => c.etapas)) return undefined;
  const setores = new Map<SetorId, Bolinha[]>();
  for (const card of cards) {
    const proxima = comecou(card) ? card.etapas!.findIndex((e) => !e.feita) : -1;
    card.etapas!.forEach((etapa, i) => {
      const setor = SETOR_DA_COLUNA[etapa.coluna.toUpperCase()];
      if (!setor) return;
      const bolinha: Bolinha = etapa.aberta || i === proxima ? 'andamento' : etapa.feita ? 'ok' : 'nao';
      setores.set(setor, [...(setores.get(setor) ?? []), bolinha]);
    });
  }
  return Object.fromEntries([...setores].map(([setor, lista]) => [setor, lista.every((b) => b === lista[0]) ? lista[0] : 'andamento']));
}

/** Cancelada no Nomus (a ordem, ou o item do pedido: 6 = cancelado, 8 = devolvido). */
export const ordemCancelada = (c: CardProducao & { statusItemPedido?: number | null }) =>
  /cancel/i.test(c.statusOrdem ?? '') || [6, 8].includes(Number(c.statusItemPedido));

/** Situação de um pedido de lista. semOrdem = nenhuma ordem de produção no Apontamento. */
export type SituacaoNaLista = SituacaoNaFabrica | 'semOrdem' | 'cancelado';

export function situacaoNaLista(numero: number, andamento: Record<number, AndamentoDoPedido>, cancelados: Set<number>, foraDaCarteira: Set<number>): SituacaoNaLista {
  if (cancelados.has(numero)) return 'cancelado';
  if (foraDaCarteira.has(numero)) return 'pronto';
  return andamento[numero]?.situacao ?? 'semOrdem';
}

/** Um pedido pode ter várias ordens: só fica pronto quando todas chegam na expedição. */
export function andamentoPorPedido(quadro: KanbanProducao): Record<number, AndamentoDoPedido> {
  const ordens = new Map<number, CardProducao[]>();
  for (const card of [...quadro.colunas.flatMap((c) => c.cards), ...quadro.filaAguardando, ...quadro.concluidos]) {
    if (ordemCancelada(card)) continue;
    // A ordem criada pela intranet chega sem pedido: o número está no nome ("OS PD 02727 ITEM 10").
    const numero = Number(/\d+/.exec(card.pedido || /^OS (PD \d+) ITEM/i.exec(card.nomeOrdem ?? '')?.[1] || '')?.[0]);
    if (!numero) continue;
    ordens.set(numero, [...(ordens.get(numero) ?? []), card]);
  }

  const pedidos: Record<number, AndamentoDoPedido> = {};
  for (const [numero, cards] of ordens) {
    const faltam = cards.filter((c) => !chegouNaExpedicao(c));
    // Ordem só de expedição (acessório) que ninguém tocou não conta como começada.
    const situacao: SituacaoNaFabrica = !cards.some(comecou) ? 'parado' : faltam.length === 0 ? 'pronto' : 'produzindo';
    pedidos[numero] = { situacao, setores: situacao === 'produzindo' ? [...new Set(faltam.map((c) => c.coluna))] : [], porSetor: bolinhasPorSetor(cards) };
  }
  return pedidos;
}

/**
 * Produção concluída (semana ou dia em verde): todos os pedidos chegaram na expedição ou já saíram da carteira
 * (entregue ou baixado). Sem pedido nenhum não conta como concluída.
 */
export function producaoConcluida(pedidos: { numero: number; foraDaCarteira: boolean }[], andamento: Record<number, AndamentoDoPedido> | null): boolean {
  return pedidos.length > 0 && pedidos.every((p) => p.foraDaCarteira || andamento?.[p.numero]?.situacao === 'pronto');
}

/** Cola em cada linha da loja as bolinhas do pedido; sem ordem no Apontamento, a linha avisa em vez de parecer parada. */
export function comStatusDaFabrica<T extends { codigo: string }>(linhas: T[], andamentos: Record<number, AndamentoDoPedido>): (T & { porSetor?: AndamentoDoPedido['porSetor']; semOrdem?: boolean })[] {
  return linhas.map((linha) => {
    const andamento = andamentos[Number(/\d+/.exec(linha.codigo)?.[0])];
    return andamento ? { ...linha, porSetor: andamento.porSetor } : { ...linha, semOrdem: true };
  });
}

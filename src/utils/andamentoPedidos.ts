import type { CardProducao, KanbanProducao } from '../types';

// Em que pé cada pedido está na fábrica, pelo quadro do Apontamento. É o que pinta as linhas da Programação.

/** pronto = chegou na expedição; produzindo = começou e ainda não chegou; parado = nada começou. */
export type SituacaoNaFabrica = 'pronto' | 'produzindo' | 'parado';

export interface AndamentoDoPedido {
  situacao: SituacaoNaFabrica;
  /** Setores onde ainda há ordem sem terminar (só para quem está em produção). */
  setores: string[];
}

// A coluna é a próxima etapa da ordem: estar na expedição quer dizer que a produção já acabou. Logística vem depois dela.
const chegouNaExpedicao = (c: CardProducao) => c.status === 'CONCLUIDO' || c.coluna === 'EXPEDIÇÃO' || c.coluna === 'LOGÍSTICA';
const comecou = (c: CardProducao) => c.status !== 'AGUARDANDO' || c.etapasConcluidas > 0;

/** Um pedido pode ter várias ordens: só fica pronto quando todas chegam na expedição. */
export function andamentoPorPedido(quadro: KanbanProducao): Record<number, AndamentoDoPedido> {
  const ordens = new Map<number, CardProducao[]>();
  for (const card of [...quadro.colunas.flatMap((c) => c.cards), ...quadro.filaAguardando, ...quadro.concluidos]) {
    const numero = Number(/\d+/.exec(card.pedido ?? '')?.[0]);
    if (!numero) continue;
    ordens.set(numero, [...(ordens.get(numero) ?? []), card]);
  }

  const pedidos: Record<number, AndamentoDoPedido> = {};
  for (const [numero, cards] of ordens) {
    const faltam = cards.filter((c) => !chegouNaExpedicao(c));
    // Ordem só de expedição (acessório) que ninguém tocou não conta como começada.
    const situacao: SituacaoNaFabrica = !cards.some(comecou) ? 'parado' : faltam.length === 0 ? 'pronto' : 'produzindo';
    pedidos[numero] = { situacao, setores: situacao === 'produzindo' ? [...new Set(faltam.map((c) => c.coluna))] : [] };
  }
  return pedidos;
}

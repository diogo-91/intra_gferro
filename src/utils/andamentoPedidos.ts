import type { CardProducao, KanbanProducao } from '../types';

// Em que pé cada pedido está na fábrica, pelo quadro do Apontamento. É o que pinta as linhas da Programação.

/** pronto = passou pela expedição; produzindo = começou e ainda não passou; parado = nada começou. */
export type SituacaoNaFabrica = 'pronto' | 'produzindo' | 'parado';

export interface AndamentoDoPedido {
  situacao: SituacaoNaFabrica;
  /** Setores onde ainda há ordem sem terminar (só para quem está em produção). */
  setores: string[];
}

// Logística vem sempre depois da expedição: ordem que está lá já passou por ela.
const passouDaExpedicao = (c: CardProducao) => c.status === 'CONCLUIDO' || c.coluna === 'LOGÍSTICA';
const comecou = (c: CardProducao) => c.status !== 'AGUARDANDO' || c.etapasConcluidas > 0;

/** Um pedido pode ter várias ordens: só fica pronto quando todas passam pela expedição. */
export function andamentoPorPedido(quadro: KanbanProducao): Record<number, AndamentoDoPedido> {
  const ordens = new Map<number, CardProducao[]>();
  for (const card of [...quadro.colunas.flatMap((c) => c.cards), ...quadro.filaAguardando, ...quadro.concluidos]) {
    const numero = Number(/\d+/.exec(card.pedido ?? '')?.[0]);
    if (!numero) continue;
    ordens.set(numero, [...(ordens.get(numero) ?? []), card]);
  }

  const pedidos: Record<number, AndamentoDoPedido> = {};
  for (const [numero, cards] of ordens) {
    const faltam = cards.filter((c) => !passouDaExpedicao(c));
    const situacao: SituacaoNaFabrica = faltam.length === 0 ? 'pronto' : cards.some(comecou) ? 'produzindo' : 'parado';
    pedidos[numero] = { situacao, setores: situacao === 'produzindo' ? [...new Set(faltam.map((c) => c.coluna))] : [] };
  }
  return pedidos;
}

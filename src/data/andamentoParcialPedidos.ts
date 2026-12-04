// Pedidos que o Nomus ainda tem como Liberados, mas dos quais parte já foi produzida e entregue (lançamentos manuais do
// app de Apontamento, server/lancamentosManuais.js). Nas telas de pedidos eles continuam em aberto, com o progresso e só o
// saldo como pendente. Quando o resto for entregue (ou o Nomus der a baixa), retire a linha daqui.

export interface AndamentoParcialDoPedido {
  /** Quantidade do pedido no Nomus, em m². */
  total: number;
  /** Já produzida e entregue, em m². */
  entregue: number;
  /** O que falta (total - entregue), em m². */
  saldo: number;
  /** Dia da entrega parcial, "AAAA-MM-DD". */
  data: string;
}

const ANDAMENTO_PARCIAL: Array<{ pedido: string; total: number; entregue: number; data: string }> = [
  { pedido: 'PD 02396', total: 4002, entregue: 3120, data: '2026-11-20' },
];

const numeroDoPedido = (codigo: string) => Number(String(codigo ?? '').replace(/\D/g, '')) || 0;

export function andamentoParcialDoPedido(codigo: string): AndamentoParcialDoPedido | undefined {
  const numero = numeroDoPedido(codigo);
  const achado = numero > 0 ? ANDAMENTO_PARCIAL.find((a) => numeroDoPedido(a.pedido) === numero) : undefined;
  return achado ? { total: achado.total, entregue: achado.entregue, saldo: Math.max(0, achado.total - achado.entregue), data: achado.data } : undefined;
}

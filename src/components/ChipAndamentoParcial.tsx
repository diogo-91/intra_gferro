import React from 'react';
import type { AndamentoParcialDoPedido } from '../data/andamentoParcialPedidos';
import { formatInteiro } from '../utils/format';

/** Aviso nas telas de pedidos de que parte do pedido já foi produzida e entregue (o resto continua em aberto). */
export const ChipAndamentoParcial: React.FC<{ andamento?: AndamentoParcialDoPedido }> = ({ andamento }) => {
  if (!andamento) return null;
  const [ano, mes, dia] = andamento.data.split('-');
  return (
    <span
      className="mt-1 inline-block whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800"
      title={`${formatInteiro(andamento.entregue)} m² já produzidos e entregues em ${dia}/${mes}/${ano}; faltam ${formatInteiro(andamento.saldo)} m². Lançamento manual, não baixado no Nomus.`}
    >
      Parcial: {formatInteiro(andamento.entregue)} de {formatInteiro(andamento.total)} m² entregues · saldo {formatInteiro(andamento.saldo)} m²
    </span>
  );
};

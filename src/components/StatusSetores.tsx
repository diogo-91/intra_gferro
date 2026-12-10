import React from 'react';
import { Check } from 'lucide-react';
import type { SetorId } from '../programacaoProducao';
import type { Bolinha } from '../utils/andamentoPedidos';

// As bolinhas de status por setor: usadas na Programação Status e na relação de pedidos de cada loja.

export const COLUNAS_DE_STATUS: { id: SetorId; nome: string }[] = [
  { id: 'corte', nome: 'Corte' },
  { id: 'corteForro', nome: 'Forro' },
  { id: 'pintura', nome: 'Pintura' },
  { id: 'colagem', nome: 'Colagem' },
  { id: 'expedicao', nome: 'Exp.' },
  { id: 'logistica', nome: 'Log.' },
];

export const BOLINHAS: Record<Bolinha, { nome: string; classe: string }> = {
  ok: { nome: 'Feito', classe: 'bg-[#16a34a] text-white' },
  andamento: { nome: 'Em processo', classe: 'bg-[#facc15] ring-1 ring-inset ring-[#ca8a04]' },
  nao: { nome: 'Não começou', classe: 'bg-[#d9d8d3] ring-1 ring-inset ring-[#bdbbb4]' },
};

export const Ponto: React.FC<{ bolinha: Bolinha; rotulo: string }> = ({ bolinha, rotulo }) => (
  <span role="img" aria-label={rotulo} title={rotulo} className={`inline-flex h-4 w-4 items-center justify-center rounded-full align-middle [print-color-adjust:exact] ${BOLINHAS[bolinha].classe}`}>
    {bolinha === 'ok' && <Check className="h-3 w-3" strokeWidth={4} aria-hidden="true" />}
  </span>
);

export const LegendaDasBolinhas: React.FC = () => (
  <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
    {(Object.keys(BOLINHAS) as Bolinha[]).map((b) => (
      <li key={b} className="flex items-center gap-1.5"><Ponto bolinha={b} rotulo={BOLINHAS[b].nome} /> {BOLINHAS[b].nome}</li>
    ))}
    <li className="text-[#66635d]">– não passa pelo setor</li>
  </ul>
);

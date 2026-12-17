import React from 'react';
import type { SemanaProgramada } from '../programacaoProducao';

const dataBr = (d: string) => d.split('-').reverse().join('/');
const metros = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });

/** Os cancelados do mês, fora da programação: não pedem material, não ocupam setor e não contam no recebível. */
export const ProgramacaoCancelados: React.FC<{ semanas: SemanaProgramada[] }> = ({ semanas }) => {
  const linhas = semanas
    .flatMap((s) => (s.cancelados ?? []).map((p) => ({ ...p, semana: s.nome.split(' (')[0] })))
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.numero - b.numero);
  return (
    <div className="rounded-xl bg-white p-5 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
      <h3 className="text-lg font-black">Pedidos cancelados ({linhas.length})</h3>
      <p className="mt-1 text-sm text-[#66635d]">Estavam programados neste mês e saíram das contas: não somam matéria-prima, capacidade nem valor a receber.</p>
      {linhas.length === 0 ? (
        <p className="mt-4 text-sm text-[#66635d]">Nenhum pedido cancelado nas semanas deste mês.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[11px] uppercase text-[#66635d]">
              <tr>{['Semana', 'Programado para', 'Pedido', 'Cliente', 'Cidade', 'Perfil', 'Cor', 'm²'].map((t) => <th key={t} className="px-2 py-2 font-bold">{t}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {linhas.map((p) => (
                <tr key={`${p.dia}-${p.numero}`}>
                  <td className="px-2 py-2">{p.semana}</td>
                  <td className="px-2 py-2 tabular-nums">{dataBr(p.dia)}</td>
                  <td className="whitespace-nowrap px-2 py-2 font-bold">{p.codigo}</td>
                  <td className="px-2 py-2">{p.cliente}</td>
                  <td className="px-2 py-2">{p.cidade}</td>
                  <td className="px-2 py-2">{p.perfil || '—'}</td>
                  <td className="px-2 py-2">{p.cor || '—'}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{metros(p.m2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

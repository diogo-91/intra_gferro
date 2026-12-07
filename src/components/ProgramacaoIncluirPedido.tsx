import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { PedidoDisponivel, SemanaProgramada } from '../programacaoProducao';

// Dashboard > Programação > Adicionar pedido: escolher um pedido da carteira para pôr no dia selecionado.

const num = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const ProgramacaoIncluirPedido: React.FC<{
  disponiveis: PedidoDisponivel[];
  semana: SemanaProgramada;
  rotuloDoDia: string;
  ocupado: boolean;
  aoIncluir: (pedido: PedidoDisponivel) => void;
}> = ({ disponiveis, semana, rotuloDoDia, ocupado, aoIncluir }) => {
  const [busca, setBusca] = useState('');
  const naSemana = useMemo(() => new Set(semana.pedidos.map((p) => p.numero)), [semana]);
  const encontrados = useMemo(() => {
    const termo = semAcento(busca.trim());
    return disponiveis
      .filter((p) => !naSemana.has(p.numero))
      .filter((p) => !termo || semAcento(`${p.codigo} ${p.cliente} ${p.cidade}`).includes(termo));
  }, [disponiveis, naSemana, busca]);

  return (
    <div className="mx-5 mt-3 rounded-2xl border border-dashed border-[#0b5fd6] bg-[#f5f9ff] p-4 text-[#0b1f4a] print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold">Incluir pedido em {rotuloDoDia}</h4>
        <label className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5">
          <Search className="h-4 w-4 text-[#8a93a8]" aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pedido, cliente ou cidade" className="w-56 text-sm outline-none" aria-label="Buscar pedido para incluir" />
        </label>
      </div>
      <div className="mt-2 max-h-64 overflow-auto rounded-lg bg-white">
        <table className="w-full min-w-[720px] text-left text-xs">
          <tbody className="divide-y divide-[#edf0f6]">
            {encontrados.slice(0, 60).map((p) => {
              const presoEmOutra = Boolean(p.onde?.gravada);
              return (
                <tr key={p.numero}>
                  <td className="whitespace-nowrap px-3 py-1.5 font-bold">{p.codigo}</td>
                  <td className="max-w-[200px] truncate px-3 py-1.5" title={p.cliente}>{p.cliente}</td>
                  <td className="px-3 py-1.5">{p.cidade || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-1.5">prazo {dataBr(p.prazo)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{num(p.m2)} m² · {num(p.bobinaKg)} kg</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{moeda(p.aReceber)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-[#8a93a8]">{p.onde ? `${presoEmOutra ? 'gravado na' : 'está na'} ${p.onde.nome}` : ''}</td>
                  <td className="px-3 py-1.5 text-right">
                    <button
                      type="button"
                      disabled={ocupado}
                      title={presoEmOutra ? `Tirar da ${p.onde?.nome} e pôr em ${rotuloDoDia}` : `Incluir em ${rotuloDoDia}`}
                      onClick={() => aoIncluir(p)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#0b5fd6] px-2 py-1 font-bold text-white disabled:bg-neutral-300"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" /> {presoEmOutra ? 'Trazer' : 'Incluir'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {encontrados.length === 0 && <tr><td className="px-3 py-3 text-[#566179]">Nenhum pedido encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      {encontrados.length > 60 && <p className="mt-1 text-[11px] text-[#566179]">Mostrando 60 de {encontrados.length} (os de prazo mais antigo primeiro). Use a busca para achar outro.</p>}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { dataBr, diaCurto, moeda, nomeDoDia, num, type PedidoDoDia, type ProgramacaoDoMes } from '../programacaoProducao';
import type { AndamentoDoPedido } from '../utils/andamentoPedidos';
import { resumirPedidos, type Totais } from '../utils/resumoProgramacao';

// Dashboard > Programação > Resumo: a visão curta de um dia (ou da semana): programado × realizado em m², o que está
// em produção, o que já chegou na expedição e quanto há a receber.

interface Props {
  dados: ProgramacaoDoMes;
  semanaSel: number;
  diaSel: number;
  aoEscolher: (semana: number, dia: number) => void;
  /** `pedidos` null = ainda sem resposta do Apontamento. */
  fabrica: { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean };
}

const CORES = { pronto: '#15803d', produzindo: '#eab308', parado: '#d4162f' } as const;

const Cartao: React.FC<{ cor?: string; titulo: string; totais: Totais; detalhe?: string }> = ({ cor, titulo, totais, detalhe }) => (
  <div className="rounded-2xl bg-white p-4 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]" style={cor ? { borderLeft: `4px solid ${cor}` } : undefined}>
    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#66635d]">{titulo}</p>
    <p className="mt-1 text-2xl font-black tabular-nums">{num(totais.m2, 2)} <span className="text-sm font-bold text-[#66635d]">m²</span></p>
    <p className="text-xs text-[#66635d]">{num(totais.pedidos)} {totais.pedidos === 1 ? 'pedido' : 'pedidos'}{detalhe ? ` · ${detalhe}` : ''}</p>
    <p className="mt-2 text-xs text-[#66635d]">A receber</p>
    <p className="text-base font-black tabular-nums text-[#0f7a45]">{moeda(totais.aReceber)}</p>
  </div>
);

export const ProgramacaoResumo: React.FC<Props> = ({ dados, semanaSel, diaSel, aoEscolher, fabrica }) => {
  const semana = dados.semanas[semanaSel];
  const [semanaToda, setSemanaToda] = useState(false);
  // Índice negativo é o corte de sábado escolhido na Programação: aqui vale o dia de produção dele.
  const indice = diaSel < 0 ? -diaSel - 1 : diaSel;
  const dia = semana?.dias[indice];

  const pedidos: PedidoDoDia[] = useMemo(() => (!semana ? [] : semanaToda ? semana.dias.flatMap((d) => d.pedidos) : dia?.pedidos ?? []), [semana, dia, semanaToda]);
  const resumo = useMemo(() => resumirPedidos(pedidos, fabrica.pedidos), [pedidos, fabrica.pedidos]);
  const porDia = useMemo(() => (semana?.dias ?? []).map((d) => ({ dia: d, resumo: resumirPedidos(d.pedidos, fabrica.pedidos) })), [semana, fabrica.pedidos]);

  if (!semana || !dia) return <p className="rounded-xl bg-white px-4 py-6 text-sm text-[#66635d]">Não há semanas a programar neste mês.</p>;

  const temStatus = Boolean(fabrica.pedidos);
  const { programado, pronto, produzindo, parado } = resumo;
  const pct = (parte: number) => (programado.m2 > 0 ? (parte / programado.m2) * 100 : 0);
  const faltam = programado.m2 - pronto.m2;
  const setores = (Object.entries(resumo.porSetor) as [string, number][]).sort((a, b) => b[1] - a[1]);
  const titulo = semanaToda ? `${semana.nome.split(' (')[0]} inteira` : `${nomeDoDia(dia.dia)}, ${dataBr(dia.dia)}`;

  return (
    <div className="space-y-3">
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-[#e9e8e4] p-1" aria-label="Semanas">
        {dados.semanas.map((s, i) => (
          <button key={s.nome} type="button" aria-pressed={i === semanaSel} onClick={() => aoEscolher(i, 0)} className={`min-w-[150px] flex-1 shrink-0 rounded-lg px-4 py-1.5 text-left text-sm transition-colors ${i === semanaSel ? 'bg-[#141414] text-white' : 'hover:bg-white/70'}`}>
            <b className="block">{s.nome.split(' (')[0]}</b>
            <span className={`block text-xs ${i === semanaSel ? 'text-neutral-400' : 'text-[#66635d]'}`}>{s.nome.match(/\((.*)\)/)?.[1]}</span>
          </button>
        ))}
      </nav>
      <div className="flex gap-2 overflow-x-auto p-0.5" aria-label="Dias">
        <button type="button" aria-pressed={semanaToda} onClick={() => setSemanaToda(true)} className={`min-w-[110px] rounded-xl border px-3 py-2 text-left text-sm ${semanaToda ? 'border-yellow-400 bg-[#fffbea] ring-1 ring-yellow-400' : 'border-[#e6e5e1] bg-white hover:border-[#c9c7c0]'}`}>
          <b className="block">Semana toda</b>
          <span className="block text-xs text-[#66635d]">{semana.dias.reduce((t, d) => t + d.pedidos.length, 0)} pedidos</span>
        </button>
        {semana.dias.map((d, i) => (
          <button key={d.dia} type="button" aria-pressed={!semanaToda && i === indice} onClick={() => { setSemanaToda(false); aoEscolher(semanaSel, i); }} className={`min-w-[120px] flex-1 rounded-xl border px-3 py-2 text-left text-sm ${!semanaToda && i === indice ? 'border-yellow-400 bg-[#fffbea] ring-1 ring-yellow-400' : 'border-[#e6e5e1] bg-white hover:border-[#c9c7c0]'}`}>
            <b className="block">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</b>
            <span className="block text-xs text-[#66635d]">{d.pedidos.length} pedidos</span>
          </button>
        ))}
      </div>

      {fabrica.falhou && !fabrica.pedidos && (
        <p className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> Sem contato com o Apontamento: só dá para mostrar o que está programado.</p>
      )}

      <section className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
        <h2 className="text-sm font-bold">Resumo de {titulo}</h2>
        <p className="mt-0.5 text-xs text-[#66635d]">Metros de telha (m²). Realizado = pedido que já chegou na expedição.</p>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
          <p className="text-sm">
            <b className="text-3xl font-black tabular-nums">{num(pronto.m2, 2)}</b> <span className="text-[#66635d]">m² realizados de</span> <b className="text-xl font-black tabular-nums">{num(programado.m2, 2)}</b> <span className="text-[#66635d]">m² programados</span>
          </p>
          {temStatus && <p className="text-2xl font-black tabular-nums">{num(pct(pronto.m2), 1)}%</p>}
        </div>
        <div className="mt-2 flex h-4 overflow-hidden rounded-full bg-[#ecebe7] [print-color-adjust:exact]" role="img" aria-label={`Realizado ${num(pct(pronto.m2), 1)}% e em produção ${num(pct(produzindo.m2), 1)}% dos metros programados`}>
          {temStatus && (
            <>
              <div style={{ width: `${pct(pronto.m2)}%`, background: CORES.pronto }} />
              <div style={{ width: `${pct(produzindo.m2)}%`, background: CORES.produzindo }} />
            </>
          )}
        </div>
        {temStatus && <p className="mt-1.5 text-xs text-[#66635d]">Faltam <b className="text-[#141414]">{num(Math.max(faltam, 0), 2)} m²</b> para terminar (em produção + ainda não começaram).</p>}
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao titulo="Programado" totais={programado} />
        {temStatus ? (
          <>
            <Cartao cor={CORES.pronto} titulo="Finalizado (na expedição)" totais={pronto} detalhe={`${num(pct(pronto.m2), 1)}% dos m²`} />
            <Cartao cor={CORES.produzindo} titulo="Em produção" totais={produzindo} detalhe={`${num(pct(produzindo.m2), 1)}% dos m²`} />
            <Cartao cor={CORES.parado} titulo="Não começou" totais={parado} detalhe={`${num(pct(parado.m2), 1)}% dos m²`} />
          </>
        ) : (
          <p className="rounded-2xl bg-white p-4 text-sm text-[#66635d] ring-1 ring-black/[0.07] sm:col-span-2 lg:col-span-3">Aguardando o Apontamento para separar finalizado, em produção e não começou.</p>
        )}
      </div>

      {temStatus && setores.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs ring-1 ring-black/[0.07]">
          <b>Onde está o que está em produção:</b>
          {setores.map(([setor, n]) => <span key={setor} className="rounded-full bg-[#fdeea6] px-2.5 py-1 font-semibold">{setor.toLowerCase()} <b className="tabular-nums">{n}</b></span>)}
        </p>
      )}

      {semanaToda ? (
        <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
          <h3 className="px-5 py-3 text-sm font-bold">Dia a dia</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-[#141414] text-[11px] text-white [print-color-adjust:exact]">
                <tr>
                  <th className="px-2 py-2 pl-5">Dia</th>
                  <th className="px-2 py-2 text-right">Pedidos</th>
                  <th className="px-2 py-2 text-right">Programado (m²)</th>
                  <th className="px-2 py-2 text-right">Realizado (m²)</th>
                  <th className="px-2 py-2 text-right">%</th>
                  <th className="px-2 py-2 text-right">Em produção (m²)</th>
                  <th className="px-2 py-2 text-right">A receber</th>
                  <th className="px-2 py-2 pr-5 text-right">A receber (finalizados)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeeeb]">
                {porDia.map(({ dia: d, resumo: r }) => (
                  <tr key={d.dia} className="even:bg-[#f9f9f7]">
                    <td className="whitespace-nowrap px-2 py-1.5 pl-5 font-bold">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.programado.pedidos}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{num(r.programado.m2, 2)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{temStatus ? num(r.pronto.m2, 2) : '—'}</td>
                    <td className="px-2 py-1.5 text-right font-bold tabular-nums">{temStatus && r.programado.m2 > 0 ? `${num((r.pronto.m2 / r.programado.m2) * 100, 0)}%` : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{temStatus ? num(r.produzindo.m2, 2) : '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.programado.aReceber > 0 ? moeda(r.programado.aReceber) : '—'}</td>
                    <td className="px-2 py-1.5 pr-5 text-right tabular-nums">{temStatus && r.pronto.aReceber > 0 ? moeda(r.pronto.aReceber) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        temStatus && produzindo.pedidos > 0 && (
          <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
            <h3 className="px-5 py-3 text-sm font-bold">Pedidos em produção neste dia</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <tbody className="divide-y divide-[#efeeeb]">
                  {dia.pedidos.filter((p) => fabrica.pedidos?.[p.numero]?.situacao === 'produzindo').map((p) => (
                    <tr key={p.codigo} className="even:bg-[#f9f9f7]">
                      <td className="whitespace-nowrap px-2 py-1.5 pl-5 font-bold">{p.codigo}</td>
                      <td className="max-w-[220px] truncate px-2 py-1.5" title={p.cliente}>{p.cliente}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{num(p.m2, 2)} m²</td>
                      <td className="px-2 py-1.5 text-[#66635d]">{fabrica.pedidos?.[p.numero]?.setores.join(', ').toLowerCase()}</td>
                      <td className="px-2 py-1.5 pr-5 text-right tabular-nums">{p.aReceberNoDia > 0 ? moeda(p.aReceberNoDia) : <span className="text-[#9a978f]">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      )}
    </div>
  );
};

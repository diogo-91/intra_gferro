import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, Truck } from 'lucide-react';
import {
  dataBr,
  diaCurto,
  moeda,
  nomeDoDia,
  num,
  rotuloCurto,
  semAcento,
  type CargaDoDia,
  type DiaProgramado,
  type PedidoDisponivel,
  type SemanaProgramada,
} from '../programacaoProducao';

// Dashboard > Programação > "Para onde vai": as cargas do dia por rota, com filtro e, em cada rota, os pedidos da
// carteira que também vão para lá (compatíveis). Os compatíveis são só para visão: nada é incluído sozinho.

export interface VisaoDaCarteira {
  disponiveis: PedidoDisponivel[];
  semanas: SemanaProgramada[];
  semanaInicio: string;
}

const avaliarTransportadora = (c: CargaDoDia) => c.km > 600 && c.kg < 2000;

export const ProgramacaoCargas: React.FC<{ dia: DiaProgramado; visao?: VisaoDaCarteira }> = ({ dia, visao }) => {
  const [busca, setBusca] = useState('');
  const [regiao, setRegiao] = useState('');
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

  /** Em que dia cada pedido está programado (no mês da tela). */
  const programadoEm = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const s of visao?.semanas ?? []) {
      for (const d of s.dias) {
        for (const p of d.pedidos) {
          mapa.set(p.numero, s.inicio === visao?.semanaInicio ? rotuloCurto(d.dia) : `${s.nome.split(' (')[0]} · ${rotuloCurto(d.dia)}`);
        }
      }
    }
    return mapa;
  }, [visao]);

  /**
   * Mesma rota da carga (sem rota cadastrada: mesma cidade), fora os que já vão neste dia. Primeiro os que têm telha, os da
   * mesma cidade e os de prazo mais antigo; revenda/acessório (sem telha) fica no fim.
   */
  const compativeisDe = (c: CargaDoDia) => {
    const cidades = new Set(c.paradas.map((x) => x.cidade));
    const noDia = new Set(dia.pedidos.map((p) => p.numero));
    return (visao?.disponiveis ?? [])
      .filter((p) => !noDia.has(p.numero) && (c.rotaNumero != null ? p.rotaNumero === c.rotaNumero : p.rotaNumero == null && cidades.has(p.cidade)))
      .map((p) => ({ ...p, mesmaCidade: cidades.has(p.cidade) }))
      .sort((a, b) => Number(b.m2 > 0) - Number(a.m2 > 0) || Number(b.mesmaCidade) - Number(a.mesmaCidade) || (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'));
  };

  const clienteDe = useMemo(() => new Map(dia.pedidos.map((p) => [p.codigo, p.cliente])), [dia]);
  const regioes = [...new Set(dia.cargas.map((c) => c.regiao))];
  const termo = semAcento(busca.trim());
  const cargas = dia.cargas.filter((c) =>
    (!regiao || c.regiao === regiao)
    && (!termo || semAcento(`${c.rota} ${c.paradas.map((x) => `${x.cidade} ${x.pedidos.map((cod) => `${cod} ${clienteDe.get(cod) ?? ''}`).join(' ')}`).join(' ')}`).includes(termo)));
  const filtrando = Boolean(termo || regiao);
  const todasAbertas = cargas.length > 0 && cargas.every((c) => abertas.has(c.rota));
  const alternar = (rota: string) => setAbertas((atual) => {
    const nova = new Set(atual);
    if (!nova.delete(rota)) nova.add(rota);
    return nova;
  });
  const soma = (campo: (c: CargaDoDia) => number) => cargas.reduce((t, c) => t + campo(c), 0);

  return (
    <div className="overflow-hidden rounded-xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)] text-[#141414]">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <Truck className="h-4 w-4 text-[#141414]" aria-hidden="true" />
        <h4 className="text-sm font-bold">Para onde vai — cargas que saem {nomeDoDia(dia.carrega).toLowerCase()}, {diaCurto(dia.carrega)}</h4>
      </div>

      {visao && (
        <div className="flex flex-wrap items-center gap-2 px-5 pt-3 text-xs print:hidden">
          <label className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#9a978f]" aria-hidden="true" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Rota, cidade, pedido ou cliente" aria-label="Filtrar cargas" className="w-52 outline-none" />
          </label>
          <select value={regiao} onChange={(e) => setRegiao(e.target.value)} aria-label="Filtrar cargas por região" className="rounded-lg border border-neutral-200 bg-white px-2 py-1.5 font-semibold">
            <option value="">Todas as regiões</option>
            {regioes.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          {filtrando && (
            <>
              <span className="text-[#66635d]">{cargas.length} de {dia.cargas.length} cargas</span>
              <button type="button" onClick={() => { setBusca(''); setRegiao(''); }} className="font-bold text-[#141414]">Limpar filtros</button>
            </>
          )}
          <button type="button" onClick={() => setAbertas(todasAbertas ? new Set() : new Set(cargas.map((c) => c.rota)))} className="ml-auto font-bold text-[#141414]">
            {todasAbertas ? 'Fechar compatíveis' : 'Abrir todos os compatíveis'}
          </button>
        </div>
      )}

      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="bg-[#f7f7f5] text-[11px] uppercase tracking-wide text-[#66635d]">
            <tr>
              <th className="px-3 py-2">Rota</th><th className="px-3 py-2">Paradas (na ordem de entrega)</th><th className="px-3 py-2 text-right">Pedidos</th>
              <th className="px-3 py-2 text-right">Carga (kg)</th><th className="px-3 py-2 text-right">Km</th><th className="px-3 py-2 text-right">Diesel (l)</th>
              <th className="px-3 py-2 text-right">Diesel</th><th className="px-3 py-2 text-right">Pedágio</th><th className="px-3 py-2 text-right">A receber</th>
            </tr>
          </thead>
          <tbody>
            {cargas.map((c) => {
              const compativeis = visao ? compativeisDe(c) : [];
              const aberta = abertas.has(c.rota);
              return (
                <React.Fragment key={c.rota}>
                  <tr className={`border-t border-[#efeeeb] ${avaliarTransportadora(c) ? 'bg-[#fde8e9]' : ''}`}>
                    <td className="px-3 py-1.5 font-bold">
                      {c.rota}
                      {avaliarTransportadora(c) && <span className="block text-[10px] font-semibold text-[#d4162f]">avaliar transportadora</span>}
                    </td>
                    <td className="px-3 py-1.5">
                      {c.paradas.map((x) => `${x.cidade} (${x.entregas})`).join(' › ') || '—'}
                      {c.semCoordenada.length > 0 && <span className="text-[#b45309]"> · sem localização: {c.semCoordenada.join(', ')}</span>}
                      <span className="block text-[11px] text-[#9a978f]">{c.paradas.flatMap((x) => x.pedidos).join(' · ')}</span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{c.pedidos}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{num(c.kg)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{num(c.km)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{num(c.litros)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{moeda(c.diesel)}</td>
                    <td className="px-3 py-1.5 text-right text-[#9a978f]">{c.pedagio == null ? 'pendente' : moeda(c.pedagio)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">{moeda(c.aReceber)}</td>
                  </tr>
                  {visao && (
                    <tr className="print:hidden">
                      <td colSpan={9} className="px-3 pb-2">
                        {compativeis.length === 0 ? (
                          <span className="text-[11px] text-[#9a978f]">Nenhum outro pedido da carteira nesta rota.</span>
                        ) : (
                          <button type="button" onClick={() => alternar(c.rota)} aria-expanded={aberta} className="inline-flex items-center gap-1 rounded-xl bg-[#fdf6d3] px-2 py-1 text-[11px] font-bold text-[#141414] hover:bg-[#fbeeb0]">
                            {aberta ? <ChevronDown className="h-3 w-3" aria-hidden="true" /> : <ChevronRight className="h-3 w-3" aria-hidden="true" />}
                            {compativeis.length} {compativeis.length === 1 ? 'pedido compatível' : 'pedidos compatíveis'}
                            <span className="font-semibold text-[#66635d]">· {num(compativeis.reduce((t, p) => t + p.m2, 0))} m² · {num(compativeis.reduce((t, p) => t + p.bobinaKg, 0))} kg · {moeda(compativeis.reduce((t, p) => t + p.aReceber, 0))} a receber</span>
                          </button>
                        )}
                        {aberta && compativeis.length > 0 && (
                          <div className="mt-1.5 max-h-72 overflow-auto rounded-lg border border-[#e6e5e1] bg-[#fbfbfa]">
                            <table className="w-full text-left text-[11px]">
                              <thead className="sticky top-0 bg-[#f1f1ee] uppercase tracking-wide text-[#66635d]">
                                <tr>
                                  <th className="px-2 py-1">Pedido</th><th className="px-2 py-1">Cliente</th><th className="px-2 py-1">Cidade</th><th className="px-2 py-1">Perfil · cor</th><th className="px-2 py-1">Prazo</th>
                                  <th className="px-2 py-1 text-right">Telha (m²)</th><th className="px-2 py-1 text-right">Bobina (kg)</th><th className="px-2 py-1 text-right">A receber</th><th className="px-2 py-1">Programado em</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#efeeeb]">
                                {compativeis.map((p) => (
                                  <tr key={p.numero}>
                                    <td className="whitespace-nowrap px-2 py-1 font-bold">{p.codigo}</td>
                                    <td className="max-w-[180px] truncate px-2 py-1" title={p.cliente}>{p.cliente}</td>
                                    <td className="px-2 py-1">{p.cidade || '—'}{p.mesmaCidade && <span className="ml-1 rounded bg-[#e7f8ef] px-1 text-[9px] font-bold text-[#0f7a45]">MESMA CIDADE</span>}</td>
                                    <td className="px-2 py-1">{[p.perfil, p.cor].filter(Boolean).join(' · ') || <span className="text-[#9a978f]">sem telha</span>}</td>
                                    <td className="whitespace-nowrap px-2 py-1">{dataBr(p.prazo)}</td>
                                    <td className="px-2 py-1 text-right tabular-nums">{num(p.m2)}</td>
                                    <td className="px-2 py-1 text-right tabular-nums">{num(p.bobinaKg)}</td>
                                    <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{p.aReceber > 0 ? moeda(p.aReceber) : '—'}</td>
                                    <td className="whitespace-nowrap px-2 py-1">{programadoEm.get(p.numero) ?? p.onde?.nome ?? <span className="text-[#b45309]">não está neste mês</span>}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {cargas.length === 0 && <tr><td colSpan={9} className="px-3 py-3 text-[#66635d]">Nenhuma carga{filtrando ? ' com esse filtro' : ' neste dia'}.</td></tr>}
            <tr className="border-t border-[#efeeeb] bg-[#f7f7f5] font-bold">
              <td className="px-3 py-2">{filtrando ? 'Total filtrado' : 'Total do dia'}</td><td />
              <td className="px-3 py-2 text-right tabular-nums">{soma((c) => c.pedidos)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{num(soma((c) => c.kg))}</td>
              <td className="px-3 py-2 text-right tabular-nums">{num(soma((c) => c.km))}</td><td />
              <td className="px-3 py-2 text-right tabular-nums">{moeda(soma((c) => c.diesel))}</td>
              <td className="px-3 py-2 text-right text-[#9a978f]">pendente</td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moeda(soma((c) => c.aReceber))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

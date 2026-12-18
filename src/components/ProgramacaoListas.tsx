import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { LISTAS_DE_PRODUCAO } from '../listasDeProducao';
import type { ProgramacaoDoMes } from '../programacaoProducao';
import { situacaoNaLista, type AndamentoDoPedido, type SituacaoNaLista } from '../utils/andamentoPedidos';
import { achouNaBusca, type OrdemDeServico } from '../utils/ordensImpressas';
import { BOLINHAS, COLUNAS_DE_STATUS, LegendaDasBolinhas, Ponto } from './StatusSetores';

/** O semáforo de cada pedido, nas mesmas cores das linhas da Programação. */
const SEMAFORO: Record<SituacaoNaLista, { nome: string; fundo: string; ponto: string }> = {
  pronto: { nome: 'Pronto', fundo: 'bg-[#d5f0de]', ponto: 'bg-[#15803d]' },
  produzindo: { nome: 'Em produção', fundo: 'bg-[#fdeea6]', ponto: 'bg-[#eab308]' },
  parado: { nome: 'Não começou', fundo: 'bg-[#fbdada]', ponto: 'bg-[#d4162f]' },
  semOrdem: { nome: 'Sem ordem', fundo: 'bg-[#fbdada]', ponto: 'bg-[#d4162f]' },
  cancelado: { nome: 'Cancelado', fundo: 'bg-[#e6e5e1]', ponto: 'bg-[#66635d]' },
};
const SITUACOES = Object.keys(SEMAFORO) as SituacaoNaLista[];

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

interface Props {
  lista: { nome: string; numeros: number[] };
  dados: ProgramacaoDoMes | null;
  fabrica: { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean };
}

/** Os pedidos de uma lista de produção, na sequência enviada, com o status de cada um. */
const ListaDeProducao: React.FC<Props> = ({ lista, dados, fabrica }) => {
  const [ordens, setOrdens] = useState<OrdemDeServico[]>([]);
  const [cancelados, setCancelados] = useState<Set<number> | null>(null);
  const [falhouCancelados, setFalhouCancelados] = useState(false);
  const [filtro, setFiltro] = useState<SituacaoNaLista | null>(null);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    let parou = false;
    const ler = () => fetch('/api/dashboard/programacao/listas/cancelados', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((corpo) => { if (!parou) { setCancelados(new Set(corpo.cancelados)); setFalhouCancelados(false); } })
      .catch(() => { if (!parou) setFalhouCancelados(true); });
    void ler();
    const repete = setInterval(ler, 5 * 60_000);
    return () => { parou = true; clearInterval(repete); };
  }, []);

  useEffect(() => { setFiltro(null); setBusca(''); }, [lista.nome]);

  // As ordens de serviço, para mostrar e buscar a O.S. de cada pedido. Sem elas a lista continua valendo.
  useEffect(() => {
    let parou = false;
    const ler = () => fetch('/api/dashboard/programacao/ordens-impressas', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((corpo) => { if (!parou) setOrdens(corpo.ordens); })
      .catch(() => {});
    void ler();
    const repete = setInterval(ler, 60_000);
    return () => { parou = true; clearInterval(repete); };
  }, []);

  /** As ordens de serviço de cada pedido (as canceladas também, para a busca achar). */
  const ordensPorPedido = useMemo(() => {
    const mapa = new Map<number, OrdemDeServico[]>();
    for (const o of ordens) if (o.numero) mapa.set(o.numero, [...(mapa.get(o.numero) ?? []), o]);
    return mapa;
  }, [ordens]);

  /** Cliente, produto e dia programado de cada pedido, e quem já saiu da carteira. */
  const { pedidos, foraDaCarteira, cancelados: canceladosDaProgramacao } = useMemo(() => {
    const pedidos = new Map<number, { cliente: string; produto: string; dia: string }>();
    const foraDaCarteira = new Set<number>();
    const cancelados = new Set<number>();
    const produto = (p: { perfil: string; cor: string }) => [p.perfil, p.cor].filter(Boolean).join(' · ');
    for (const o of ordens) if (o.numero && o.cliente) pedidos.set(o.numero, { cliente: o.cliente, produto: o.produto, dia: '' });
    for (const p of dados?.disponiveis ?? []) pedidos.set(p.numero, { cliente: p.cliente, produto: produto(p), dia: p.onde?.inicio ?? '' });
    for (const s of dados?.semanas ?? []) {
      for (const c of s.cancelados ?? []) { cancelados.add(c.numero); pedidos.set(c.numero, { cliente: c.cliente, produto: produto(c), dia: c.dia }); }
      for (const d of s.dias) for (const p of d.pedidos) {
        pedidos.set(p.numero, { cliente: p.cliente, produto: produto(p), dia: d.dia });
        if (p.foraDaCarteira) foraDaCarteira.add(p.numero);
      }
    }
    return { pedidos, foraDaCarteira, cancelados };
  }, [dados, ordens]);

  const linhas = useMemo(() => {
    if (!fabrica.pedidos) return null;
    const todosCancelados = new Set([...(cancelados ?? []), ...canceladosDaProgramacao]);
    return lista.numeros.map((numero) => ({ numero, situacao: situacaoNaLista(numero, fabrica.pedidos!, todosCancelados, foraDaCarteira) }));
  }, [lista, fabrica.pedidos, cancelados, canceladosDaProgramacao, foraDaCarteira]);

  const visiveis = (linhas ?? []).filter((l) => (!filtro || l.situacao === filtro)
    && achouNaBusca(busca, l.numero, (ordensPorPedido.get(l.numero) ?? []).map((o) => o.nomeOrdem), pedidos.get(l.numero)?.cliente));

  return (
    <div className="rounded-xl bg-white p-5 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">{lista.nome} · {lista.numeros.length} pedidos</h3>
          <p className="mt-1 text-sm text-[#66635d]">Na sequência enviada. O status acompanha o Apontamento e os cancelamentos do Nomus.</p>
        </div>
        <LegendaDasBolinhas />
      </div>

      {(fabrica.falhou && !fabrica.pedidos) && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#d4162f]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Sem contato com o Apontamento: não há como mostrar o status agora.</p>}
      {falhouCancelados && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#d4162f]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Não foi possível conferir os cancelados no Nomus: algum pode aparecer como ativo.</p>}

      {!linhas ? (
        !fabrica.falhou && <p className="mt-4 text-sm text-[#66635d]">Lendo o status no Apontamento...</p>
      ) : (
        <>
          <label className="mt-4 flex items-center gap-2 rounded-lg border border-[#e6e5e1] px-3 py-2">
            <Search className="h-4 w-4 text-[#66635d]" aria-hidden="true" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pedido, O.S. ou cliente" aria-label="Buscar pedido, O.S. ou cliente" className="w-full bg-transparent text-sm outline-none" />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {SITUACOES.map((s) => (
              <button key={s} type="button" aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? null : s)} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold ${SEMAFORO[s].fundo} ${filtro === s ? 'ring-2 ring-[#141414]' : ''}`}>
                <i className={`h-2 w-2 rounded-full ${SEMAFORO[s].ponto}`} aria-hidden="true" /> {SEMAFORO[s].nome} ({linhas.filter((l) => l.situacao === s).length})
              </button>
            ))}
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-[11px] uppercase text-[#66635d]">
                <tr>
                  {['Situação', 'Pedido / O.S.', 'Cliente', 'Produto', 'Programado'].map((t) => <th key={t} className="px-2 py-2 font-bold">{t}</th>)}
                  {COLUNAS_DE_STATUS.map((c) => <th key={c.id} className="w-[56px] px-1 py-2 text-center font-bold">{c.nome}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeeeb]">
                {visiveis.map(({ numero, situacao }) => {
                  const p = pedidos.get(numero);
                  const porSetor = situacao === 'cancelado' ? undefined : fabrica.pedidos?.[numero]?.porSetor;
                  const os = (ordensPorPedido.get(numero) ?? []).filter((o) => o.situacao !== 'cancelada').map((o) => o.nomeOrdem.replace(/\s*-\s*\d+$/, '').replace(/^OS PD \d+ /i, 'OS ')).join(', ');
                  return (
                    <tr key={numero}>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${SEMAFORO[situacao].fundo}`}>
                          <i className={`h-2.5 w-2.5 rounded-full ${SEMAFORO[situacao].ponto}`} aria-hidden="true" /> {SEMAFORO[situacao].nome}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <span className={`whitespace-nowrap font-bold ${situacao === 'cancelado' ? 'line-through' : ''}`}>PD {String(numero).padStart(5, '0')}</span>
                        {os && <span className="block max-w-[120px] truncate text-[11px] text-[#66635d]" title={os}>{os}</span>}
                      </td>
                      <td className="max-w-[170px] truncate px-2 py-1.5" title={p?.cliente}>{p?.cliente || '—'}</td>
                      <td className="max-w-[140px] truncate px-2 py-1.5" title={p?.produto}>{p?.produto || '—'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{p?.dia ? diaMes(p.dia) : '—'}</td>
                      {COLUNAS_DE_STATUS.map((c) => {
                        const bolinha = porSetor?.[c.id];
                        return (
                          <td key={c.id} className="px-1 py-1.5 text-center">
                            {bolinha ? <Ponto bolinha={bolinha} rotulo={`${c.nome}: ${BOLINHAS[bolinha].nome.toLowerCase()}`} /> : <span className="text-[#bdbbb4]">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                {visiveis.length === 0 && <tr><td colSpan={5 + COLUNAS_DE_STATUS.length} className="px-2 py-4 text-[#66635d]">Nenhum pedido encontrado.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

/** A aba Listas Programação PCP: um botão por lista enviada e os pedidos da escolhida. */
export const ProgramacaoListas: React.FC<Omit<Props, 'lista'>> = (props) => {
  const [escolhida, setEscolhida] = useState(LISTAS_DE_PRODUCAO[0].id);
  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap items-center gap-2" aria-label="Listas de produção">
        {LISTAS_DE_PRODUCAO.map((l) => (
          <button key={l.id} type="button" aria-pressed={escolhida === l.id} onClick={() => setEscolhida(l.id)} className={`rounded-full px-4 py-1.5 text-xs font-bold transition active:scale-[0.97] ${escolhida === l.id ? 'bg-yellow-400 text-[#141414]' : 'bg-white ring-1 ring-black/15 hover:bg-[#f9f9f8]'}`}>
            {l.nome}
          </button>
        ))}
      </nav>
      <ListaDeProducao lista={LISTAS_DE_PRODUCAO.find((l) => l.id === escolhida)!} {...props} />
    </div>
  );
};

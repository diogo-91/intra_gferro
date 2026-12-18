import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Eye, Loader2, Printer, Search, Undo2 } from 'lucide-react';
import { LISTAS_DE_PRODUCAO } from '../listasDeProducao';
import type { ProgramacaoDoMes } from '../programacaoProducao';
import type { AndamentoDoPedido } from '../utils/andamentoPedidos';
import { ProgramacaoListas } from './ProgramacaoListas';
import type { OrdemDeServico, SituacaoDaOrdem } from '../utils/ordensImpressas';

const URL_ORDENS = '/api/dashboard/programacao/ordens-impressas';
const POR_VEZ = 200;

type Andada = Exclude<SituacaoDaOrdem, 'aguardando'>;
const CORES: Record<Andada, { nome: string; linha: string; ponto: string }> = {
  processo: { nome: 'Em processo', linha: 'bg-[#fdeea6]', ponto: 'bg-[#eab308]' },
  finalizada: { nome: 'Finalizada', linha: 'bg-[#d5f0de]', ponto: 'bg-[#15803d]' },
  cancelada: { nome: 'Cancelada', linha: 'bg-[#fbdada]', ponto: 'bg-[#d4162f]' },
};
const ANDADAS = Object.keys(CORES) as Andada[];

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** As ordens de serviço: a lista para imprimir (marcando o que já saiu) e, num botão, as que já andaram. */
export const ProgramacaoOrdensImpressas: React.FC<{ dados: ProgramacaoDoMes | null; fabrica: { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean } }> = ({ dados, fabrica }) => {
  /** Lista de produção aberta; null = as ordens de serviço. */
  const [lista, setLista] = useState<string | null>(null);
  const [ordens, setOrdens] = useState<OrdemDeServico[] | null>(null);
  const [erro, setErro] = useState('');
  const [andadas, setAndadas] = useState(false);
  const [escolhida, setEscolhida] = useState<Andada>('processo');
  const [busca, setBusca] = useState('');
  const [soFaltam, setSoFaltam] = useState(false);
  const [limite, setLimite] = useState(POR_VEZ);
  const [gravando, setGravando] = useState<number[]>([]);

  const ler = useCallback(async () => {
    try {
      const resposta = await fetch(URL_ORDENS, { credentials: 'include' });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível ler as ordens de serviço.');
      setOrdens(corpo.ordens);
      setErro('');
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível ler as ordens de serviço.');
    }
  }, []);

  useEffect(() => {
    void ler();
    const repete = setInterval(() => void ler(), 60_000);
    return () => clearInterval(repete);
  }, [ler]);

  /** Cliente e semana programada de cada pedido, pelo que a programação já tem carregado. */
  const pedidos = useMemo(() => {
    const mapa = new Map<number, { cliente: string; semana: string }>();
    for (const p of dados?.disponiveis ?? []) mapa.set(p.numero, { cliente: p.cliente, semana: p.onde?.inicio ?? '' });
    for (const s of dados?.semanas ?? []) for (const p of s.pedidos) mapa.set(p.numero, { cliente: p.cliente, semana: s.inicio });
    return mapa;
  }, [dados]);

  const marcar = async (ordem: OrdemDeServico) => {
    setGravando((g) => [...g, ordem.idOrdem]);
    try {
      const resposta = await fetch(`${URL_ORDENS}/${ordem.idOrdem}`, {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ impressa: !ordem.impressa }),
      });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível gravar. Tente de novo.');
      setOrdens((lista) => lista?.map((o) => (o.idOrdem === ordem.idOrdem ? { ...o, impressa: corpo.impressa } : o)) ?? null);
      setErro('');
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível gravar. Tente de novo.');
    } finally {
      setGravando((g) => g.filter((id) => id !== ordem.idOrdem));
    }
  };

  const paraImprimir = useMemo(() => (ordens ?? []).filter((o) => o.situacao === 'aguardando'), [ordens]);
  const impressas = paraImprimir.filter((o) => o.impressa).length;

  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const serve = (o: OrdemDeServico) => !termo || `${o.nomeOrdem} ${o.pedido} ${o.produto} ${pedidos.get(o.numero ?? 0)?.cliente ?? o.cliente}`.toLowerCase().includes(termo);
    const semana = (o: OrdemDeServico) => pedidos.get(o.numero ?? 0)?.semana || '9999';
    if (andadas) return (ordens ?? []).filter((o) => o.situacao === escolhida && serve(o)).sort((a, b) => b.idOrdem - a.idOrdem);
    return paraImprimir
      .filter((o) => (!soFaltam || !o.impressa) && serve(o))
      .sort((a, b) => semana(a).localeCompare(semana(b)) || (a.numero ?? 0) - (b.numero ?? 0) || a.nomeOrdem.localeCompare(b.nomeOrdem));
  }, [ordens, paraImprimir, andadas, escolhida, busca, soFaltam, pedidos]);

  useEffect(() => { setLimite(POR_VEZ); }, [andadas, escolhida, busca, soFaltam]);

  const listas = (
    <nav className="flex flex-wrap items-center gap-2" aria-label="Listas de produção">
      {[{ id: null, nome: 'Ordens de serviço' }, ...LISTAS_DE_PRODUCAO].map((l) => (
        <button key={l.nome} type="button" aria-pressed={lista === l.id} onClick={() => setLista(l.id)} className={`rounded-full px-4 py-1.5 text-xs font-bold transition active:scale-[0.97] ${lista === l.id ? 'bg-yellow-400 text-[#141414]' : 'bg-white ring-1 ring-black/15 hover:bg-[#f9f9f8]'}`}>
          {l.nome}
        </button>
      ))}
    </nav>
  );
  const escolhidaNaLista = LISTAS_DE_PRODUCAO.find((l) => l.id === lista);
  if (escolhidaNaLista) {
    return (
      <div className="space-y-3">
        {listas}
        <ProgramacaoListas lista={escolhidaNaLista} dados={dados} fabrica={fabrica} ordens={ordens ?? []} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
    {listas}
    <div className="rounded-xl bg-white p-5 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">{andadas ? 'Ordens que já andaram' : 'Ordens de serviço para imprimir'}</h3>
          <p className="mt-1 text-sm text-[#66635d]">
            {andadas ? 'Em processo, finalizadas e canceladas.' : <>Ainda não começaram: <b>{paraImprimir.length - impressas}</b> para imprimir · <b className="text-[#15803d]">{impressas}</b> impressas.</>}
          </p>
        </div>
        <button type="button" onClick={() => setAndadas(!andadas)} className="inline-flex items-center gap-2 rounded-lg bg-[#141414] px-4 py-2 text-xs font-bold text-white transition active:scale-[0.97]">
          {andadas ? <Printer className="h-4 w-4 text-yellow-400" aria-hidden="true" /> : <Eye className="h-4 w-4 text-yellow-400" aria-hidden="true" />}
          {andadas ? 'Voltar para as ordens a imprimir' : 'Ver em processo, finalizadas e canceladas'}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-[#e6e5e1] px-3 py-2">
          <Search className="h-4 w-4 text-[#66635d]" aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar ordem, pedido, cliente ou produto" className="w-full bg-transparent text-sm outline-none" />
        </label>
        {andadas ? (
          <div className="flex flex-wrap gap-2">
            {ANDADAS.map((s) => (
              <button key={s} type="button" aria-pressed={s === escolhida} onClick={() => setEscolhida(s)} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold ${CORES[s].linha} ${s === escolhida ? 'ring-2 ring-[#141414]' : ''}`}>
                <i className={`h-2 w-2 rounded-full ${CORES[s].ponto}`} aria-hidden="true" /> {CORES[s].nome} ({(ordens ?? []).filter((o) => o.situacao === s).length})
              </button>
            ))}
          </div>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={soFaltam} onChange={(e) => setSoFaltam(e.target.checked)} /> Mostrar só as que faltam imprimir
          </label>
        )}
      </div>

      {erro && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#d4162f]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> {erro}</p>}

      {!ordens ? (
        !erro && <p className="mt-4 flex items-center gap-2 text-sm text-[#66635d]"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Lendo as ordens no Apontamento...</p>
      ) : linhas.length === 0 ? (
        <p className="mt-4 text-sm text-[#66635d]">Nenhuma ordem nesta lista.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="text-[11px] uppercase text-[#66635d]">
              <tr>{[...(andadas ? [] : ['Impressão']), 'Semana', 'Ordem de serviço', 'Pedido', 'Cliente', 'Produto', 'Qtde', ...(andadas ? ['Onde está', 'Impressa'] : [])].map((t) => <th key={t} className="px-2 py-2 font-bold">{t}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-white">
              {linhas.slice(0, limite).map((o) => {
                const pedido = pedidos.get(o.numero ?? 0);
                return (
                  <tr key={o.idOrdem} className={o.situacao !== 'aguardando' ? CORES[o.situacao].linha : o.impressa ? 'bg-[#d5f0de]' : 'bg-[#fafaf9]'}>
                    {!andadas && (
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <button
                          type="button"
                          disabled={gravando.includes(o.idOrdem)}
                          onClick={() => void marcar(o)}
                          title={o.impressa ? `Impressa em ${quando(o.impressa.em)} por ${o.impressa.por}. Clique para desfazer.` : 'Marcar como impressa'}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition active:scale-[0.97] disabled:opacity-50 ${o.impressa ? 'bg-[#15803d] text-white' : 'bg-white ring-1 ring-black/15 hover:bg-[#f1f1ee]'}`}
                        >
                          {o.impressa ? <><Check className="h-3.5 w-3.5" aria-hidden="true" /> Impressa <Undo2 className="h-3 w-3 opacity-70" aria-hidden="true" /></> : <><Printer className="h-3.5 w-3.5" aria-hidden="true" /> Marcar impressa</>}
                        </button>
                      </td>
                    )}
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums">{pedido?.semana ? diaMes(pedido.semana) : '—'}</td>
                    <td className="whitespace-nowrap px-2 py-2 font-bold">{o.nomeOrdem}</td>
                    <td className="whitespace-nowrap px-2 py-2">{o.pedido || '—'}</td>
                    <td className="px-2 py-2">{pedido?.cliente || o.cliente || '—'}</td>
                    <td className="px-2 py-2">{o.produto || '—'}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{o.quantidade ? `${o.quantidade} ${o.unidade.toLowerCase()}` : '—'}</td>
                    {andadas && (
                      <>
                        <td className="whitespace-nowrap px-2 py-2">{o.setor ? o.setor.toLowerCase() : CORES[o.situacao as Andada].nome.toLowerCase()}</td>
                        <td className="whitespace-nowrap px-2 py-2">{o.impressa ? quando(o.impressa.em) : '—'}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {linhas.length > limite && (
        <button type="button" onClick={() => setLimite(limite + POR_VEZ)} className="mt-3 rounded-lg px-4 py-2 text-xs font-bold ring-1 ring-black/15 hover:bg-[#f9f9f8]">
          Mostrar mais ({linhas.length - limite} restantes)
        </button>
      )}
    </div>
    </div>
  );
};

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, Search } from 'lucide-react';
import {
  abaixoDoMinimo,
  comUnidade,
  controlado,
  formatarQtd,
  resumirCategoria,
  type ItemEstoque,
  type PainelEstoque,
  type SituacaoEstoque,
} from '../estoque';

// Dashboard > Estoque: o almoxarifado do app de Apontamento de Produção, só leitura (entradas, retiradas e contagens
// continuam no app, com o responsável). Cartões por categoria, alertas de reposição, histórico de movimentos e a lista.

// ---- Ilustrações das categorias (ids dos gradientes únicos por cartão) ----

const Bobina: React.FC<{ p: string }> = ({ p }) => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <defs>
      <radialGradient id={`${p}rb`} cx=".4" cy=".35" r=".75"><stop offset="0" stopColor="#d9dde3" /><stop offset=".6" stopColor="#8b929c" /><stop offset="1" stopColor="#4b525c" /></radialGradient>
      <linearGradient id={`${p}rs`} x1="0" x2="1"><stop offset="0" stopColor="#3a4049" /><stop offset=".5" stopColor="#9aa1ab" /><stop offset="1" stopColor="#4b525c" /></linearGradient>
    </defs>
    <ellipse cx="50" cy="40" rx="22" ry="30" fill={`url(#${p}rs)`} />
    <ellipse cx="38" cy="37" rx="30" ry="32" fill={`url(#${p}rb)`} />
    <ellipse cx="38" cy="37" rx="24" ry="26" fill="none" stroke="#5c636d" strokeWidth="2" />
    <ellipse cx="38" cy="37" rx="9" ry="10" fill="#2a2f36" />
    <ellipse cx="38" cy="37" rx="5" ry="5.5" fill="#6f7782" />
  </svg>
);

const Fixador: React.FC<{ p: string }> = ({ p }) => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <defs><linearGradient id={`${p}fx`} x1="0" x2="1"><stop offset="0" stopColor="#6c737d" /><stop offset=".45" stopColor="#e8ebef" /><stop offset="1" stopColor="#7b838d" /></linearGradient></defs>
    <g transform="rotate(8 22 38)">
      <rect x="6" y="6" width="32" height="12" rx="5" fill={`url(#${p}fx)`} />
      <rect x="15" y="18" width="14" height="42" fill={`url(#${p}fx)`} />
      <path d="M15 24h14M15 30h14M15 36h14M15 42h14M15 48h14M15 54h14" stroke="#555c66" strokeWidth="2" />
      <path d="M15 60l7 10 7-10z" fill="#8a919b" />
    </g>
    <g transform="rotate(-18 58 38)">
      <ellipse cx="58" cy="14" rx="17" ry="9" fill="#9aa1ab" />
      <ellipse cx="58" cy="12" rx="15" ry="7" fill="#d7dbe0" />
      <path d="M52 11h12M58 7v10" stroke="#555c66" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="51" y="19" width="14" height="40" fill={`url(#${p}fx)`} />
      <path d="M51 25h14M51 31h14M51 37h14M51 43h14M51 49h14" stroke="#555c66" strokeWidth="2" />
      <path d="M51 59l7 10 7-10z" fill="#8a919b" />
    </g>
  </svg>
);

const Bloco: React.FC<{ p: string }> = ({ p }) => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <defs>
      <linearGradient id={`${p}bt`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#e3e6ea" /></linearGradient>
      <linearGradient id={`${p}bl`} x1="0" x2="1"><stop offset="0" stopColor="#e9ebee" /><stop offset="1" stopColor="#cfd3d9" /></linearGradient>
      <linearGradient id={`${p}br`} x1="0" x2="1"><stop offset="0" stopColor="#d4d8de" /><stop offset="1" stopColor="#b9bec6" /></linearGradient>
    </defs>
    <polygon points="40,6 74,22 40,38 6,22" fill={`url(#${p}bt)`} stroke="#d5d9df" />
    <polygon points="6,22 40,38 40,70 6,54" fill={`url(#${p}bl)`} />
    <polygon points="74,22 40,38 40,70 74,54" fill={`url(#${p}br)`} />
  </svg>
);

const Placas: React.FC<{ cor?: string }> = ({ cor = '#dde0e5' }) => (
  <svg viewBox="0 0 90 74" className="h-full w-full" aria-hidden="true">
    <polygon points="8,52 50,66 86,52 44,40" fill="#c9cdd4" />
    <polygon points="8,52 50,66 50,72 8,58" fill="#b4b9c1" /><polygon points="50,66 86,52 86,58 50,72" fill="#9ea4ad" />
    <polygon points="8,38 50,52 86,38 44,26" fill={cor} />
    <polygon points="8,38 50,52 50,58 8,44" fill="#c3c8cf" /><polygon points="50,52 86,38 86,44 50,58" fill="#adb2bb" />
    <polygon points="8,24 50,38 86,24 44,12" fill="#f3f4f6" stroke="#d5d9df" />
    <polygon points="8,24 50,38 50,44 8,30" fill="#d0d4da" /><polygon points="50,38 86,24 86,30 50,44" fill="#b9bec6" />
  </svg>
);

const Tinta: React.FC<{ p: string }> = ({ p }) => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <defs>
      <linearGradient id={`${p}ct`} x1="0" x2="1"><stop offset="0" stopColor="#7d848e" /><stop offset=".35" stopColor="#eef0f3" /><stop offset=".7" stopColor="#b5bbc3" /><stop offset="1" stopColor="#6a717b" /></linearGradient>
      <linearGradient id={`${p}pb`} x1="0" x2="1"><stop offset="0" stopColor="#1368e0" /><stop offset=".5" stopColor="#4aa3ff" /><stop offset="1" stopColor="#0a4cb5" /></linearGradient>
    </defs>
    <path d="M10 22v38c0 7 14 11 30 11s30-4 30-11V22z" fill={`url(#${p}ct)`} />
    <ellipse cx="40" cy="22" rx="30" ry="10" fill="#c9ced5" />
    <ellipse cx="40" cy="22" rx="26" ry="8" fill={`url(#${p}pb)`} />
    <path d="M14 24c0 5 3 4 3 12 0 5 4 5 4-1s2-5 3-9c4 2 14 3 20 3 5 0 8-1 11-3 2 5 2 6 3 9s4 3 4-2 4-6 4-9z" fill={`url(#${p}pb)`} opacity=".95" />
    <ellipse cx="40" cy="22" rx="30" ry="10" fill="none" stroke="#9aa1ab" strokeWidth="2" />
  </svg>
);

const Tubo: React.FC<{ p: string }> = ({ p }) => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <defs>
      <linearGradient id={`${p}tb`} x1="0" x2="1"><stop offset="0" stopColor="#0a3aa3" /><stop offset=".5" stopColor="#3d7bf0" /><stop offset="1" stopColor="#0a2f87" /></linearGradient>
      <linearGradient id={`${p}tg`} x1="0" x2="1"><stop offset="0" stopColor="#8b929c" /><stop offset=".5" stopColor="#f1f3f5" /><stop offset="1" stopColor="#7d848e" /></linearGradient>
    </defs>
    <g transform="rotate(42 40 37)">
      <path d="M31 6h18l-2 8H33z" fill={`url(#${p}tg)`} />
      <rect x="35" y="0" width="10" height="8" rx="2" fill="#c8cdd4" />
      <path d="M33 14h14l8 44H25z" fill={`url(#${p}tb)`} />
      <rect x="27" y="58" width="26" height="9" rx="2" fill={`url(#${p}tg)`} />
    </g>
  </svg>
);

const Epi: React.FC = () => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <path d="M12 50c0-17 12-30 28-30s28 13 28 30z" fill="#facc15" />
    <path d="M34 20h12v30H34z" fill="#eab308" />
    <rect x="6" y="48" width="68" height="9" rx="4" fill="#ca8a04" />
    <path d="M20 46c0-12 6-20 14-23" stroke="#fde68a" strokeWidth="3" fill="none" strokeLinecap="round" />
  </svg>
);

const Caixa: React.FC = () => (
  <svg viewBox="0 0 80 74" className="h-full w-full" aria-hidden="true">
    <polygon points="40,8 72,22 40,36 8,22" fill="#e7c896" />
    <polygon points="8,22 40,36 40,68 8,54" fill="#d4ab6a" />
    <polygon points="72,22 40,36 40,68 72,54" fill="#c0955a" />
    <path d="M24 15l32 14v10" stroke="#f5e3c3" strokeWidth="4" fill="none" />
  </svg>
);

function Ilustracao({ categoria }: { categoria: string }) {
  const p = useId().replace(/:/g, '');
  if (categoria === 'Bobinas') return <Bobina p={p} />;
  if (categoria === 'Blocos de EPS') return <Bloco p={p} />;
  if (categoria === 'Placas de EPS') return <Placas />;
  if (categoria === 'Placas de PIR') return <Placas cor="#fde68a" />;
  if (categoria === 'Fixadores') return <Fixador p={p} />;
  if (categoria === 'Cola') return <Tubo p={p} />;
  if (categoria === 'Tintas') return <Tinta p={p} />;
  if (categoria === 'EPI e consumíveis') return <Epi />;
  return <Caixa />;
}

// ---- Peças da tela ----

const SITUACAO: Record<SituacaoEstoque, { rotulo: string; classe: string }> = {
  ZERADO: { rotulo: 'Zerado', classe: 'bg-red-100 text-red-700 border-red-200' },
  BAIXO: { rotulo: 'Abaixo do mínimo', classe: 'bg-amber-100 text-amber-800 border-amber-200' },
  OK: { rotulo: 'Ok', classe: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  SEM_USO: { rotulo: 'Sem estoque', classe: 'bg-neutral-100 text-neutral-500 border-neutral-200' },
};

type FiltroSituacao = 'todas' | 'abaixo' | SituacaoEstoque;

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const diaCurto = (chave: string) => chave.split('-').reverse().slice(0, 2).join('/');
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function Anel({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="9" />
      {pct > 0 && <circle cx="32" cy="32" r={r} fill="none" stroke="#17d67c" strokeWidth="9" strokeDasharray={`${(pct / 100) * c} ${c}`} strokeLinecap="round" />}
    </svg>
  );
}

function Kpi({ icone, valor, rotulo, destaque, extra }: { icone: React.ReactNode; valor: string; rotulo: string; destaque?: boolean; extra?: React.ReactNode }) {
  return (
    <div className={`flex items-center gap-4 rounded-2xl border border-white/10 px-5 py-4 shadow-lg ${destaque ? 'bg-gradient-to-b from-[#15346d] to-[#102b5c]' : 'bg-white/[0.06]'}`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center">{icone}</span>
      <div className="min-w-0 flex-1">
        <span className="block text-3xl font-black leading-none tabular-nums">{valor}</span>
        <span className="mt-1 block text-[13px] leading-tight text-[#d5deee]">{rotulo}</span>
      </div>
      {extra}
    </div>
  );
}

export const EstoqueDashboard: React.FC = () => {
  const [dados, setDados] = useState<PainelEstoque | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [dias, setDias] = useState(7);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [situacao, setSituacao] = useState<FiltroSituacao>('todas');
  const [todosAlertas, setTodosAlertas] = useState(false);
  const listaRef = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async (forcar = false) => {
    setCarregando(true);
    try {
      const resposta = await fetch(`/api/dashboard/estoque?dias=${dias}${forcar ? '&atualizar=1' : ''}`);
      // Durante uma implantação quem responde é o servidor da frente, com uma página no lugar dos dados.
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok || !corpo) throw new Error(corpo?.error || `Não foi possível ler o estoque (o servidor respondeu ${resposta.status}). Tente de novo em instantes.`);
      setDados(corpo as PainelEstoque);
      setErro(null);
    } catch (e: any) {
      setErro(e.message || 'Não foi possível ler o estoque.');
    } finally {
      setCarregando(false);
    }
  }, [dias]);

  useEffect(() => {
    void carregar();
    const id = window.setInterval(() => void carregar(), 2 * 60_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  const itens = dados?.itens ?? [];
  const controlados = useMemo(() => itens.filter(controlado), [itens]);
  const abaixo = useMemo(() => controlados.filter(abaixoDoMinimo), [controlados]);
  const zerados = abaixo.filter((i) => i.situacao === 'ZERADO').length;
  const nivel = controlados.length ? Math.round(((controlados.length - abaixo.length) / controlados.length) * 100) : 0;
  const categorias = useMemo(() => (dados?.categorias ?? []).filter((c) => itens.some((i) => i.categoria === c)), [dados, itens]);
  const resumos = useMemo(() => categorias.map((c) => resumirCategoria(c, itens)), [categorias, itens]);

  const alertas = useMemo(
    () => [...abaixo].sort((a, b) => (a.situacao === b.situacao ? 0 : a.situacao === 'ZERADO' ? -1 : 1) || (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR')),
    [abaixo],
  );

  const filtrados = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    return itens.filter((i) => {
      if (categoria && i.categoria !== categoria) return false;
      if (situacao === 'abaixo' ? !abaixoDoMinimo(i) : situacao !== 'todas' && i.situacao !== situacao) return false;
      const alvo = semAcento(`${i.codigo} ${i.nome} ${i.prateleira}`);
      return termos.every((t) => alvo.includes(t));
    });
  }, [itens, busca, categoria, situacao]);

  const irParaLista = (cat: string, sit: FiltroSituacao = 'todas') => {
    setCategoria(cat);
    setSituacao(sit);
    window.setTimeout(() => listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const maxDia = Math.max(1, ...(dados?.movimentosPorDia ?? []).map((d) => Math.max(d.entradas, d.saidas)));
  const totalMov = (dados?.movimentosPorDia ?? []).reduce((t, d) => ({ entradas: t.entradas + d.entradas, saidas: t.saidas + d.saidas, ajustes: t.ajustes + d.ajustes }), { entradas: 0, saidas: 0, ajustes: 0 });
  const passoRotulo = (dados?.movimentosPorDia.length ?? 0) > 10 ? 5 : 1;

  return (
    <div className="space-y-5">
      {/* Cabeçalho e indicadores */}
      <section className="rounded-3xl bg-gradient-to-b from-[#0b1d46] via-[#081533] to-[#07122b] p-5 text-white shadow-xl sm:p-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
              <defs><linearGradient id="estoque-gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f8bff" /><stop offset="1" stopColor="#0b5fd6" /></linearGradient></defs>
              <rect x="2" y="26" width="10" height="20" rx="1.5" fill="url(#estoque-gb)" />
              <rect x="19" y="15" width="10" height="31" rx="1.5" fill="url(#estoque-gb)" />
              <rect x="36" y="3" width="10" height="43" rx="1.5" fill="url(#estoque-gb)" />
            </svg>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#8fb4ff]">Dashboard • Estoque</span>
              <h1 className="text-2xl font-black leading-tight sm:text-3xl">Dashboard de Estoque</h1>
              <p className="text-sm text-[#cfd8ea]">Almoxarifado do app de Apontamento de Produção (não usa o estoque do Nomus){dados ? ` · atualizado às ${new Date(dados.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
            </div>
          </div>
          <button type="button" onClick={() => void carregar(true)} disabled={carregando} className="inline-flex items-center gap-2 self-start rounded-xl border border-white/10 bg-white/[0.08] px-4 py-2.5 text-sm font-semibold hover:bg-white/[0.14] disabled:opacity-50 lg:self-auto">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} aria-hidden="true" /> Atualizar
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            destaque
            valor={dados ? String(categorias.length) : '—'}
            rotulo={dados ? `Tipos de materiais · ${itens.length} itens cadastrados` : 'Tipos de materiais'}
            icone={<svg viewBox="0 0 64 64" className="h-12 w-12"><polygon points="32,4 58,18 32,32 6,18" fill="#59a9ff" /><polygon points="6,18 32,32 32,62 6,46" fill="#1b74f0" /><polygon points="58,18 32,32 32,62 58,46" fill="#0d57cf" /></svg>}
          />
          <Kpi
            valor={dados ? String(controlados.length - abaixo.length) : '—'}
            rotulo="Itens em estoque (acima do mínimo)"
            icone={<svg viewBox="0 0 60 60" className="h-11 w-11"><circle cx="30" cy="30" r="29" fill="#16d377" /><path d="M16 31l9.5 9.5L44 21" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          />
          <Kpi
            valor={dados ? String(abaixo.length) : '—'}
            rotulo={`${abaixo.length === 1 ? 'Item abaixo' : 'Itens abaixo'} do mínimo${zerados ? ` · ${zerados} zerado${zerados === 1 ? '' : 's'}` : ''}`}
            icone={<svg viewBox="0 0 64 60" className="h-11 w-11"><path d="M32 3C16 3 4 13 4 26c0 6 3 11 8 15l-2 14 14-8c3 1 6 1 8 1 16 0 28-10 28-23S48 3 32 3z" fill="#f59a14" /><rect x="29" y="14" width="6" height="19" rx="3" fill="#fff" /><circle cx="32" cy="41" r="3.4" fill="#fff" /></svg>}
          />
          <Kpi
            destaque
            valor={dados ? `${nivel}%` : '—'}
            rotulo="Nível médio de estoque"
            icone={<svg viewBox="0 0 60 60" className="h-11 w-11"><rect x="2" y="30" width="12" height="28" rx="2" fill="#18c3e8" /><rect x="20" y="18" width="12" height="40" rx="2" fill="#18c3e8" /><rect x="38" y="30" width="12" height="28" rx="2" fill="#18c3e8" /><path d="M8 22l14-12 10 8 22-14" fill="none" stroke="#22d98a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            extra={<Anel pct={nivel} />}
          />
        </div>
      </section>

      {erro && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{erro}{dados ? ' Mostrando a última leitura.' : ''}</span>
        </div>
      )}

      {!dados && !erro && (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-neutral-200 bg-white p-10 text-sm text-neutral-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0b5fd6]" aria-hidden="true" /> Lendo o almoxarifado do Apontamento...
        </div>
      )}

      {dados && (
        <>
          {/* Cartões por categoria + resumo */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {resumos.map((r) => {
              const atencao = r.abaixo > 0;
              const semControle = r.controlados === 0;
              return (
                <button
                  key={r.categoria}
                  type="button"
                  onClick={() => irParaLista(r.categoria)}
                  className="flex flex-col rounded-2xl border border-[#edf0f6] bg-white p-4 text-left text-[#0b1f4a] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5fd6]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-11 w-12 shrink-0"><Ilustracao categoria={r.categoria} /></span>
                      <span className="text-base font-bold leading-tight">{r.categoria}<span className="block text-[11px] font-medium text-[#566179]">{r.itens} {r.itens === 1 ? 'item' : 'itens'}</span></span>
                    </div>
                    <span className={`shrink-0 rounded-lg px-2.5 py-0.5 text-xs font-bold text-white ${semControle ? 'bg-neutral-400' : atencao ? 'bg-[#e8243c]' : 'bg-[#17d67c]'}`}>
                      {semControle ? 'Sem controle' : atencao ? 'Atenção' : 'OK'}
                    </span>
                  </div>
                  <div className="mt-4 flex">
                    <div className="min-w-0 flex-1"><small className="block text-xs text-[#566179]">Estoque atual</small><strong className="block text-base font-bold leading-tight">{r.atual}</strong></div>
                    <div className="min-w-0 flex-1 border-l border-[#e3e7ef] pl-3"><small className="block text-xs text-[#566179]">Mínimo</small><strong className="block text-base font-bold leading-tight">{r.minimo}</strong></div>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#e6e9f0]" title={`${r.acima} de ${r.controlados} itens controlados acima do mínimo`}>
                    <i className={`block h-full rounded-full ${atencao ? 'bg-[#e8243c]' : 'bg-[#18c964]'}`} style={{ width: `${r.nivel}%` }} />
                  </div>
                  <span className="mt-1.5 text-[11px] text-[#566179]">{semControle ? 'nenhum item com mínimo ou movimento' : atencao ? `${r.abaixo} abaixo do mínimo${r.zerados ? ` (${r.zerados} zerado${r.zerados === 1 ? '' : 's'})` : ''}` : `${r.acima} de ${r.controlados} acima do mínimo`}</span>
                </button>
              );
            })}
            <div className="relative flex flex-col rounded-2xl bg-gradient-to-b from-[#0f2757] to-[#0a1b40] p-4 text-white shadow-lg">
              <span className="text-base font-semibold">Resumo do Estoque</span>
              <span className="mt-3 text-4xl font-black leading-none tabular-nums">{controlados.length - abaixo.length} de {controlados.length}</span>
              <span className="mt-2 text-sm text-[#dfe6f5]">itens acima do mínimo</span>
              <div className="mt-3 space-y-1.5 text-[13px] text-[#d7e0f2]">
                <div className="flex w-44 items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#17d67c]" />Acima do mínimo<b className="ml-auto font-semibold">{controlados.length - abaixo.length}</b></div>
                <div className="flex w-44 items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#e8243c]" />Abaixo do mínimo<b className="ml-auto font-semibold">{abaixo.length}</b></div>
                <div className="flex w-44 items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-white/30" />Sem controle<b className="ml-auto font-semibold">{itens.length - controlados.length}</b></div>
              </div>
              <div
                className="absolute right-4 top-12 h-24 w-24 rounded-full"
                style={{
                  background: `conic-gradient(#e8243c 0 ${controlados.length ? (abaixo.length / controlados.length) * 360 : 0}deg, #17d67c 0 360deg)`,
                  WebkitMask: 'radial-gradient(circle, transparent 0 31px, #000 32px)',
                  mask: 'radial-gradient(circle, transparent 0 31px, #000 32px)',
                  opacity: controlados.length ? 1 : 0.25,
                }}
                aria-hidden="true"
              />
            </div>
          </section>

          {/* Histórico + alertas */}
          <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-[#0b1f4a] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">Histórico de Movimentações</h2>
                <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-sm font-semibold text-[#0b5fd6]" aria-label="Período do histórico">
                  <option value={7}>Últimos 7 dias</option>
                  <option value={30}>Últimos 30 dias</option>
                </select>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-[#566179]">
                <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#18c964]" />{totalMov.entradas} entradas</span>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#0b5fd6]" />{totalMov.saidas} saídas</span>
                {totalMov.ajustes > 0 && <span>{totalMov.ajustes} ajustes de contagem</span>}
              </div>
              <div className="mt-4 flex h-36 items-end gap-1 border-b border-[#e3e7ef]">
                {dados.movimentosPorDia.map((d) => (
                  <div key={d.dia} className="flex h-full flex-1 items-end justify-center gap-px" title={`${diaCurto(d.dia)}: ${d.entradas} entradas, ${d.saidas} saídas${d.ajustes ? `, ${d.ajustes} ajustes` : ''}`}>
                    <i className="block w-1/2 max-w-[22px] rounded-t bg-[#18c964]" style={{ height: `${(d.entradas / maxDia) * 100}%` }} />
                    <i className="block w-1/2 max-w-[22px] rounded-t bg-gradient-to-b from-[#0f67e0] to-[#0a4fb8]" style={{ height: `${(d.saidas / maxDia) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex gap-1 text-[11px] font-semibold text-[#2b3550]">
                {dados.movimentosPorDia.map((d, i) => <span key={d.dia} className="flex-1 text-center">{i % passoRotulo === 0 || i === dados.movimentosPorDia.length - 1 ? diaCurto(d.dia) : ''}</span>)}
              </div>
              {totalMov.entradas + totalMov.saidas + totalMov.ajustes === 0 && <p className="mt-3 text-xs text-[#566179]">Nenhum movimento registrado no almoxarifado neste período.</p>}
            </div>

            <div className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-[#0b1f4a] shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Alertas e Ações Necessárias</h2>
                {alertas.length > 0 && <button type="button" onClick={() => irParaLista('', 'abaixo')} className="text-sm font-semibold text-[#0b5fd6] hover:underline">Ver na lista</button>}
              </div>
              <div className="mt-3 space-y-2">
                {alertas.length === 0 && dados.alertas.retiradasSemSaldo.length === 0 && (
                  <p className="rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800">Nenhum item abaixo do mínimo.</p>
                )}
                {(todosAlertas ? alertas : alertas.slice(0, 5)).map((i) => (
                  <div key={i.id} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${i.situacao === 'ZERADO' ? 'bg-[#fde8e9]' : 'bg-amber-50'}`}>
                    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true"><circle cx="14" cy="14" r="13" fill={i.situacao === 'ZERADO' ? '#e8243c' : '#f59a14'} /><rect x="12.4" y="6.5" width="3.2" height="10" rx="1.6" fill="#fff" /><circle cx="14" cy="20.4" r="1.9" fill="#fff" /></svg>
                    <span className="min-w-0 flex-1">
                      <b>{i.nome}</b> {i.situacao === 'ZERADO' ? 'está zerado' : `está abaixo do mínimo (${formatarQtd(i.saldo)} de ${formatarQtd(i.pontoPedido ?? 0)})`}
                      {i.diasRestantes != null && i.situacao !== 'ZERADO' && <span className="text-[#566179]"> · dura {i.diasRestantes} {i.diasRestantes === 1 ? 'dia' : 'dias'}</span>}
                    </span>
                    {i.comprar > 0 && <span className="shrink-0 rounded-full bg-[#fbd3d6] px-3 py-1 text-xs font-bold text-[#d4162f]">Repor {comUnidade(i.comprar, i.unidade)}</span>}
                  </div>
                ))}
                {alertas.length > 5 && (
                  <button type="button" onClick={() => setTodosAlertas((v) => !v)} className="text-sm font-semibold text-[#0b5fd6] hover:underline">
                    {todosAlertas ? 'Mostrar menos' : `Mostrar os outros ${alertas.length - 5}`}
                  </button>
                )}
                {dados.alertas.retiradasSemSaldo.map((m, k) => (
                  <div key={`${m.item}-${m.em}-${k}`} className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Retirada sem saldo: <b>{comUnidade(m.quantidade, m.unidade)}</b> de {m.item} em {dataHora(m.em)} — confira se faltou lançar uma entrada.
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Lista de itens */}
          <section ref={listaRef} className="scroll-mt-4 overflow-hidden rounded-2xl border border-[#edf0f6] bg-white text-[#0b1f4a] shadow-sm">
            <div className="flex flex-col gap-3 border-b border-neutral-100 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-base font-bold">Itens do almoxarifado</h2>
                <p className="text-xs text-[#566179]">{filtrados.length} de {itens.length} itens · entradas, retiradas e contagens são feitas no app de Apontamento (aba Almoxarifado)</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" aria-hidden="true" />
                  <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar item, código ou prateleira" aria-label="Buscar item" className="h-9 w-64 rounded-lg border border-neutral-200 pl-8 pr-2 text-sm" />
                </label>
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className="h-9 rounded-lg border border-neutral-200 px-2 text-sm">
                  <option value="">Todas as categorias</option>
                  {categorias.map((c) => <option key={c}>{c}</option>)}
                </select>
                <select value={situacao} onChange={(e) => setSituacao(e.target.value as FiltroSituacao)} aria-label="Situação" className="h-9 rounded-lg border border-neutral-200 px-2 text-sm">
                  <option value="todas">Todas as situações</option>
                  <option value="abaixo">Abaixo do mínimo (inclui zerados)</option>
                  <option value="ZERADO">Zerados</option>
                  <option value="OK">Ok</option>
                  <option value="SEM_USO">Sem estoque</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-[#f5f7fb] text-left text-[11px] font-bold uppercase tracking-wide text-[#566179]">
                  <tr>
                    <th className="px-4 py-2.5">Item</th>
                    <th className="px-3 py-2.5">Categoria</th>
                    <th className="px-3 py-2.5 text-right">Saldo</th>
                    <th className="px-3 py-2.5 text-right">Mínimo</th>
                    <th className="px-3 py-2.5 text-right">Consumo/dia</th>
                    <th className="px-3 py-2.5 text-right">Dura</th>
                    <th className="px-3 py-2.5">Situação</th>
                    <th className="px-3 py-2.5">Último movimento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filtrados.map((i: ItemEstoque) => (
                    <tr key={i.id} className="hover:bg-[#f5f7fb]/60">
                      <td className="px-4 py-2.5"><b className="block">{i.nome}</b><span className="text-[11px] text-[#566179]">{i.codigo}{i.prateleira ? ` · prateleira ${i.prateleira}` : ''}</span></td>
                      <td className="px-3 py-2.5 text-[#566179]">{i.categoria}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums">{comUnidade(i.saldo, i.unidade)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.pontoPedido != null ? <>{formatarQtd(i.pontoPedido)}{i.minimoOrigem === 'AUTOMATICO' && <span className="ml-1 text-[10px] text-[#566179]">(auto)</span>}</> : '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.consumoDiario > 0 ? formatarQtd(i.consumoDiario) : '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{i.diasRestantes != null ? `${i.diasRestantes} d` : '—'}</td>
                      <td className="px-3 py-2.5"><span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${SITUACAO[i.situacao]?.classe ?? ''}`}>{SITUACAO[i.situacao]?.rotulo ?? i.situacao}</span>{i.parado && <span className="ml-1 text-[10px] text-[#566179]">parado</span>}</td>
                      <td className="px-3 py-2.5 text-[#566179]">{dataHora(i.ultimoMovimento)}</td>
                    </tr>
                  ))}
                  {filtrados.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-[#566179]">Nenhum item com esse filtro.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {/* Últimos movimentos */}
          {dados.ultimosMovimentos.length > 0 && (
            <section className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-[#0b1f4a] shadow-sm">
              <h2 className="text-base font-bold">Últimos movimentos</h2>
              <ul className="mt-3 divide-y divide-neutral-100 text-sm">
                {dados.ultimosMovimentos.slice(0, 15).map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                    <span className="w-28 shrink-0 text-xs text-[#566179]">{dataHora(m.em)}</span>
                    <span className={`w-24 shrink-0 text-xs font-bold ${m.delta > 0 ? 'text-emerald-700' : m.delta < 0 ? 'text-[#0b5fd6]' : 'text-neutral-500'}`}>{m.rotulo}</span>
                    <span className="min-w-0 flex-1"><b>{comUnidade(m.quantidade, m.unidade)}</b> · {m.item}{m.semSaldo && <span className="ml-1 text-[11px] font-semibold text-amber-700">(sem saldo)</span>}</span>
                    {m.quem && <span className="text-xs text-[#566179]">{m.quem}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  ChevronRight,
  Cog,
  FileDown,
  Forklift,
  GitBranch,
  HardHat,
  Info,
  LayoutGrid,
  Layers,
  Loader2,
  Maximize,
  Minimize,
  PaintBucket,
  Scissors,
  Search,
  Truck,
  Undo2,
  Users,
  Warehouse,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEPARTAMENTOS,
  DEPARTAMENTO_TOPO,
  iniciais,
  type Departamento,
  type DepartamentoId,
  type OrganogramaDados,
  type PessoaOrganograma,
} from '../organograma';
import { FantasmaArraste, corDoTexto, departamentoPorId, useArrastar } from './OrganogramaArraste';
import { Planta3D } from './OrganogramaPlanta3D';

// Dashboard > Organograma: a estrutura da fábrica em árvore, por departamento, por equipe e em 3D.
// Em qualquer visão dá para arrastar um funcionário para outro departamento; a mudança fica gravada para todos.

type Aba = 'geral' | 'departamentos' | 'equipe' | 'planta';

const ABAS: ReadonlyArray<{ id: Aba; nome: string; icone: React.ElementType }> = [
  { id: 'geral', nome: 'Visão Geral', icone: GitBranch },
  { id: 'departamentos', nome: 'Por Departamentos', icone: LayoutGrid },
  { id: 'equipe', nome: 'Por Equipe', icone: Users },
  { id: 'planta', nome: 'Planta 3D', icone: Box },
];

const ICONES: Record<DepartamentoId, React.ElementType> = {
  encarregado: HardHat,
  'corte-forro': Scissors,
  pintura: PaintBucket,
  'colagem-eps': Layers,
  'maquina-eps': Cog,
  almoxarifado: Warehouse,
  empilhadeira: Forklift,
  logistica: Truck,
};

const LARGURA_ARVORE = 1320;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const pessoasTexto = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;

const CSS = `
.og-ramo { position: relative; padding: 34px 9px 0; }
.og-ramo::before { content: ''; position: absolute; top: 0; left: 50%; height: 34px; border-left: 2px solid #cbd5e1; margin-left: -1px; }
.og-ramo::after { content: ''; position: absolute; top: 0; left: 0; right: 0; border-top: 2px solid #cbd5e1; }
.og-ramo:first-child::after { left: 50%; }
.og-ramo:last-child::after { right: 50%; }
.og-ramo:only-child::after { display: none; }
.og-avatar { position: relative; display: grid; place-items: center; flex: none; border-radius: 9999px; font-weight: 800; box-shadow: 0 0 0 2px #fff, 0 1px 3px rgba(0,0,0,.25); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; transition: transform 150ms cubic-bezier(.23,1,.32,1); animation: og-entra 240ms cubic-bezier(.23,1,.32,1); }
.og-avatar:hover { transform: translateY(-3px) scale(1.08); z-index: 5; }
.og-avatar:active { transform: scale(.96); cursor: grabbing; }
.og-sombra { opacity: .3; }
.og-cartao { transition: box-shadow 160ms ease-out, transform 160ms ease-out, background-color 160ms ease-out; }
@keyframes og-entra { from { opacity: 0; transform: translateY(-8px) scale(.9); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .og-avatar, .og-cartao { animation: none; transition: none; } }
`;

interface AvatarProps { pessoa: PessoaOrganograma; cor: string; tamanho: number; sobreposto?: boolean; arrastando: boolean; onPointerDown: (e: React.PointerEvent) => void }

const Avatar: React.FC<AvatarProps> = ({ pessoa, cor, tamanho, sobreposto, arrastando, onPointerDown }) => (
  <span
    role="button"
    tabIndex={0}
    aria-label={`${pessoa.nome}, arraste para outro departamento`}
    title={`${pessoa.nome} · arraste para outro departamento`}
    onPointerDown={onPointerDown}
    className={`og-avatar ${arrastando ? 'og-sombra' : ''}`}
    style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.36, marginLeft: sobreposto ? -tamanho * 0.34 : 0, background: `linear-gradient(145deg, color-mix(in srgb, ${cor} 70%, #fff), ${cor})`, color: corDoTexto(cor) }}
  >
    {iniciais(pessoa.nome)}
  </span>
);

interface Contexto {
  pessoasDe: (id: DepartamentoId) => PessoaOrganograma[];
  iniciar: (p: PessoaOrganograma) => (e: React.PointerEvent) => void;
  arrastandoId: string | null;
  sobre: DepartamentoId | null;
  destaque: DepartamentoId | null;
}

const CartaoDepartamento: React.FC<{ depto: Departamento; ctx: Contexto }> = ({ depto, ctx }) => {
  const Icone = ICONES[depto.id];
  const membros = ctx.pessoasDe(depto.id);
  const aceso = ctx.destaque === depto.id || ctx.sobre === depto.id;
  return (
    <div
      data-area={depto.id}
      className="og-cartao w-[172px] rounded-2xl border-[1.5px] p-3"
      style={{ borderColor: depto.cor, background: `color-mix(in srgb, ${depto.cor} ${aceso ? 20 : 8}%, #fff)`, boxShadow: aceso ? `0 0 0 4px color-mix(in srgb, ${depto.cor} 35%, transparent), 0 8px 24px -8px ${depto.cor}` : '0 4px 14px -6px rgba(15,23,42,.25)', transform: aceso ? 'translateY(-3px)' : undefined }}
    >
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: depto.cor, color: corDoTexto(depto.cor) }}><Icone className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-extrabold leading-tight text-zinc-900">{depto.nome}</h3>
          <p className="text-[11px] text-zinc-500">{pessoasTexto(membros.length)}</p>
        </div>
      </div>
      <div className="mt-2.5 flex min-h-[28px] flex-wrap items-center pl-[9px]">
        {membros.length === 0 && <span className="-ml-[9px] text-[11px] text-zinc-400">Solte alguém aqui</span>}
        {membros.map((p) => <Avatar key={p.id} pessoa={p} cor={depto.cor} tamanho={28} sobreposto arrastando={ctx.arrastandoId === p.id} onPointerDown={ctx.iniciar(p)} />)}
      </div>
    </div>
  );
};

const CartaoTopo: React.FC<{ depto: Departamento; ctx: Contexto }> = ({ depto, ctx }) => {
  const membros = ctx.pessoasDe(depto.id);
  const aceso = ctx.destaque === depto.id || ctx.sobre === depto.id;
  return (
    <div
      data-area={depto.id}
      className="og-cartao flex min-w-[260px] items-center gap-3 rounded-2xl border-2 bg-[#141414] px-4 py-3 text-white"
      style={{ borderColor: depto.cor, boxShadow: aceso ? `0 0 0 4px color-mix(in srgb, ${depto.cor} 40%, transparent), 0 10px 30px -8px ${depto.cor}` : '0 8px 24px -8px rgba(0,0,0,.5)', transform: aceso ? 'translateY(-3px)' : undefined }}
    >
      <div className="flex items-center pl-[16px]">
        {membros.length === 0 && <span className="-ml-[16px] grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white/50"><HardHat className="h-6 w-6" /></span>}
        {membros.map((p) => <Avatar key={p.id} pessoa={p} cor={depto.cor} tamanho={48} sobreposto arrastando={ctx.arrastandoId === p.id} onPointerDown={ctx.iniciar(p)} />)}
      </div>
      <div>
        <h3 className="text-base font-extrabold leading-tight">{membros.length ? membros.map((p) => p.nome).join(' · ') : depto.nome}</h3>
        <p className="text-xs font-semibold" style={{ color: depto.cor }}>{depto.nome}</p>
      </div>
    </div>
  );
};

export const OrganogramaFabrica: React.FC = () => {
  const [dados, setDados] = useState<OrganogramaDados | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<Aba>('geral');
  const [foco, setFoco] = useState<DepartamentoId | null>(null);
  const [passando, setPassando] = useState<DepartamentoId | null>(null);
  const [zoom, setZoom] = useState(1);
  const [larguraCaixa, setLarguraCaixa] = useState(1000);
  const [telaCheia, setTelaCheia] = useState(false);
  const [busca, setBusca] = useState('');
  const cartaoRef = useRef<HTMLElement>(null);
  const arvoreRef = useRef<HTMLDivElement>(null);

  const pessoas = useMemo(() => dados?.pessoas ?? [], [dados]);
  const pessoasDe = useCallback((id: DepartamentoId) => pessoas.filter((p) => p.depto === id), [pessoas]);

  // ---- Carregar e gravar ----

  const carregar = useCallback(async () => {
    try {
      const resposta = await fetch('/api/dashboard/organograma');
      if (!resposta.ok) throw new Error((await resposta.json().catch(() => ({}))).error || 'Não foi possível carregar o organograma.');
      setDados(await resposta.json());
      setErro('');
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível carregar o organograma.');
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const chamar = async (metodo: 'PUT' | 'DELETE', corpo?: unknown) => {
    const resposta = await fetch('/api/dashboard/organograma', {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const json = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(json.error || 'Não foi possível salvar.');
    return json as OrganogramaDados;
  };

  const mover = async (id: string, depto: DepartamentoId) => {
    if (!dados) return;
    const antes = dados;
    setDados({ ...dados, pessoas: dados.pessoas.map((p) => (p.id === id ? { ...p, depto } : p)) });
    setSalvando(true);
    setErro('');
    try {
      setDados(await chamar('PUT', { movimentos: [{ id, depto }] }));
    } catch (e: any) {
      setDados(antes);
      setErro(e?.message || 'Não foi possível salvar a mudança.');
    } finally {
      setSalvando(false);
    }
  };

  const restaurar = async () => {
    if (!window.confirm('Voltar todos os funcionários para a organização inicial? As mudanças feitas até agora serão desfeitas para todo mundo.')) return;
    setSalvando(true);
    setErro('');
    try {
      setDados(await chamar('DELETE'));
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível restaurar.');
    } finally {
      setSalvando(false);
    }
  };

  const { arraste, iniciar } = useArrastar((id, depto) => void mover(id, depto), salvando);

  // ---- Árvore: cabe na largura disponível; o zoom do usuário vem por cima ----

  useEffect(() => {
    const el = arvoreRef.current;
    if (!el) return;
    const medir = () => setLarguraCaixa(el.clientWidth);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [aba, dados !== null]);

  useEffect(() => {
    const mudou = () => setTelaCheia(document.fullscreenElement === cartaoRef.current);
    document.addEventListener('fullscreenchange', mudou);
    return () => document.removeEventListener('fullscreenchange', mudou);
  }, []);

  const alternarTelaCheia = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void cartaoRef.current?.requestFullscreen?.();
  };

  const topo = departamentoPorId.get(DEPARTAMENTO_TOPO)!;
  const filhos = useMemo(() => DEPARTAMENTOS.filter((d) => d.id !== DEPARTAMENTO_TOPO), []);

  if (!dados) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-sm text-zinc-500">
        {erro ? <span className="text-red-600">{erro}</span> : <><Loader2 className="h-4 w-4 animate-spin" /> Carregando o organograma…</>}
      </div>
    );
  }

  const destaque = passando ?? foco;
  const ctx: Contexto = { pessoasDe, iniciar, arrastandoId: arraste?.id ?? null, sobre: arraste?.sobre ?? null, destaque };
  const ajuste = Math.min(1, (larguraCaixa - 24) / LARGURA_ARVORE);
  const atualizado = dados.atualizadoEm ? new Date(dados.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).replace(', ', ' às ') : null;
  const btnZoom = 'grid h-9 w-9 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-[transform,background-color] duration-150 hover:bg-zinc-50 active:scale-95';
  const equipe = [...pessoas].filter((p) => p.nome.toLowerCase().includes(busca.trim().toLowerCase())).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <div className="space-y-4">
      <style>{CSS}</style>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Organograma da Empresa</h1>
          <p className="mt-1 text-sm text-zinc-500">Visualize a estrutura organizacional e navegue pelos departamentos. Arraste um funcionário para mudar de departamento.</p>
        </div>
        <button type="button" onClick={() => void restaurar()} disabled={salvando} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 transition-[transform,background-color] duration-150 hover:bg-zinc-50 active:scale-[0.97] disabled:opacity-50">
          <Undo2 className="h-4 w-4" /> Organização inicial
        </button>
      </header>

      {erro && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">{erro}</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <section ref={cartaoRef} className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
            <div className="flex flex-wrap gap-2" role="tablist">
              {ABAS.map(({ id, nome, icone: Icone }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={aba === id}
                  onClick={() => setAba(id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-[transform,background-color,color] duration-150 active:scale-[0.97] ${aba === id ? 'border-[#141414] bg-[#141414] text-white' : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'}`}
                >
                  <Icone className="h-4 w-4" /> {nome}
                </button>
              ))}
            </div>
            {aba === 'geral' && (
              <div className="flex gap-1.5">
                <button type="button" className={btnZoom} title="Aproximar" aria-label="Aproximar" onClick={() => setZoom((z) => limitar(z * 1.15, 0.5, 1.8))}><ZoomIn className="h-4 w-4" /></button>
                <button type="button" className={btnZoom} title="Afastar" aria-label="Afastar" onClick={() => setZoom((z) => limitar(z / 1.15, 0.5, 1.8))}><ZoomOut className="h-4 w-4" /></button>
                <button type="button" className={btnZoom} title={telaCheia ? 'Sair da tela cheia' : 'Tela cheia'} aria-label={telaCheia ? 'Sair da tela cheia' : 'Tela cheia'} onClick={alternarTelaCheia}>{telaCheia ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}</button>
              </div>
            )}
          </div>

          <div className="min-h-[540px] flex-1 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:18px_18px]">
            {aba === 'geral' && (
              <div ref={arvoreRef} className="overflow-auto p-3" style={{ maxHeight: telaCheia ? 'calc(100vh - 150px)' : undefined }}>
                <div className="mx-auto flex flex-col items-center py-4" style={{ width: LARGURA_ARVORE, zoom: ajuste * zoom }}>
                  <CartaoTopo depto={topo} ctx={ctx} />
                  <div className="h-9 border-l-2 border-slate-300" />
                  <div className="flex">
                    {filhos.map((depto) => (
                      <div key={depto.id} className="og-ramo"><CartaoDepartamento depto={depto} ctx={ctx} /></div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {aba === 'departamentos' && (
              <div className="grid gap-3 p-4 md:grid-cols-2 2xl:grid-cols-3">
                {DEPARTAMENTOS.map((depto) => {
                  const Icone = ICONES[depto.id];
                  const membros = pessoasDe(depto.id);
                  const aceso = destaque === depto.id || arraste?.sobre === depto.id;
                  return (
                    <div key={depto.id} data-area={depto.id} className="og-cartao rounded-2xl border-[1.5px] p-4" style={{ borderColor: depto.cor, background: `color-mix(in srgb, ${depto.cor} ${aceso ? 18 : 7}%, #fff)`, boxShadow: aceso ? `0 0 0 4px color-mix(in srgb, ${depto.cor} 35%, transparent)` : undefined }}>
                      <div className="mb-3 flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: depto.cor, color: corDoTexto(depto.cor) }}><Icone className="h-5 w-5" /></span>
                        <div className="flex-1"><h3 className="font-extrabold text-zinc-900">{depto.nome}</h3><p className="text-xs text-zinc-500">{pessoasTexto(membros.length)}</p></div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {membros.length === 0 && <p className="w-full rounded-lg border border-dashed border-zinc-300 py-4 text-center text-xs text-zinc-400">Arraste alguém para cá</p>}
                        {membros.map((p) => (
                          <div key={p.id} className={`flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-sm font-semibold text-zinc-800 shadow-sm ring-1 ring-zinc-200 ${arraste?.id === p.id ? 'opacity-30' : ''}`}>
                            <Avatar pessoa={p} cor={depto.cor} tamanho={28} arrastando={false} onPointerDown={iniciar(p)} />
                            {p.nome}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {aba === 'equipe' && (
              <div className="p-4">
                <label className="relative mb-3 block max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar funcionário" className="w-full rounded-lg border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-zinc-500" />
                </label>
                <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
                  {equipe.map((p) => {
                    const depto = departamentoPorId.get(p.depto)!;
                    return (
                      <div key={p.id} className="flex items-center gap-3 border-b border-zinc-100 px-3 py-2 last:border-b-0">
                        <Avatar pessoa={p} cor={depto.cor} tamanho={32} arrastando={false} onPointerDown={() => undefined} />
                        <span className="flex-1 text-sm font-semibold text-zinc-900">{p.nome}</span>
                        <select
                          value={p.depto}
                          disabled={salvando}
                          onChange={(e) => void mover(p.id, e.target.value as DepartamentoId)}
                          aria-label={`Departamento de ${p.nome}`}
                          className="rounded-lg border-2 bg-white px-2 py-1.5 text-sm font-semibold outline-none"
                          style={{ borderColor: depto.cor }}
                        >
                          {DEPARTAMENTOS.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
                        </select>
                      </div>
                    );
                  })}
                  {equipe.length === 0 && <p className="p-6 text-center text-sm text-zinc-400">Ninguém encontrado.</p>}
                </div>
              </div>
            )}

            {aba === 'planta' && <div className="p-3"><Planta3D pessoas={pessoas} destaque={destaque} salvando={salvando} mover={(id, depto) => void mover(id, depto)} /></div>}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-2"><Info className="h-4 w-4 text-blue-500" /> {atualizado ? `Última atualização: ${atualizado}${dados.atualizadoPor ? ` por ${dados.atualizadoPor}` : ''}` : 'Organização inicial, sem mudanças.'}</span>
            <span className="flex items-center gap-4">
              {salvando
                ? <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-600"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvando…</span>
                : <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Estrutura atualizada</span>}
              <a href="/api/dashboard/organograma/pdf" download className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 transition-[transform,background-color] duration-150 hover:bg-zinc-50 active:scale-[0.97]">
                <FileDown className="h-4 w-4" /> Exportar PDF
              </a>
            </span>
          </footer>
        </section>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-zinc-900"><Layers className="h-4 w-4 text-blue-600" /> Departamentos</h2>
            <ul>
              {DEPARTAMENTOS.map((depto) => {
                const n = pessoasDe(depto.id).length;
                const ativo = foco === depto.id;
                return (
                  <li key={depto.id}>
                    <button
                      type="button"
                      onClick={() => setFoco(ativo ? null : depto.id)}
                      onMouseEnter={() => setPassando(depto.id)}
                      onMouseLeave={() => setPassando(null)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors duration-150 ${ativo ? 'bg-zinc-100' : 'hover:bg-zinc-50'}`}
                    >
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: depto.cor }} />
                      <span className="flex-1"><span className="block text-sm font-bold text-zinc-900">{depto.nome}</span><span className="block text-xs text-zinc-500">{pessoasTexto(n)}</span></span>
                      <ChevronRight className="h-4 w-4 text-zinc-400" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-yellow-100 text-yellow-700"><Users className="h-6 w-6" /></span>
            <div><p className="text-3xl font-extrabold leading-none text-zinc-900">{pessoas.length}</p><p className="mt-1 text-xs font-semibold text-zinc-500">Colaboradores em {DEPARTAMENTOS.length} departamentos</p></div>
          </div>
        </aside>
      </div>

      <FantasmaArraste arraste={arraste} pessoas={pessoas} />
    </div>
  );
};

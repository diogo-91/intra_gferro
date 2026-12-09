import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, RotateCw, Undo2, Users, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { CenaDoDepartamento, PostePlaca } from './organogramaCenas';
import {
  DEPARTAMENTOS,
  iniciais,
  type Departamento,
  type DepartamentoId,
  type OrganogramaDados,
  type PessoaOrganograma,
} from '../organograma';

// Dashboard > Organograma: a planta da fábrica em 3D, com um departamento em cada área.
// Arraste um funcionário para outra área e a mudança fica gravada para todo mundo.
// Arraste o fundo para girar a planta; a roda do mouse (ou os botões) dá zoom.

const LARGURA = 1100;
const ALTURA = 720;
const ESPESSURA_CHAO = 10;
const ESPESSURA_AREA = 14;
const ALTURA_POSTE = 78; // a placa do departamento fica no alto de um poste, acima das máquinas
const FIGURA_L = 72; // pegada de cada funcionário no chão
const FIGURA_A = 70;

interface Area { x: number; y: number; w: number; h: number }

/** Onde cada departamento fica na planta (coordenadas do chão, em px). */
const AREAS: Record<DepartamentoId, Area> = {
  almoxarifado: { x: 30, y: 30, w: 250, h: 200 },
  'maquina-eps': { x: 300, y: 30, w: 200, h: 200 },
  'colagem-eps': { x: 520, y: 30, w: 550, h: 200 },
  'corte-forro': { x: 30, y: 260, w: 250, h: 200 },
  encarregado: { x: 300, y: 260, w: 200, h: 200 },
  pintura: { x: 520, y: 260, w: 550, h: 200 },
  empilhadeira: { x: 30, y: 490, w: 250, h: 200 },
  logistica: { x: 300, y: 490, w: 770, h: 200 },
};

const PELES = ['#f6d3b3', '#e8b98f', '#d19a6c', '#b57a4f', '#8d5a3a', '#f0c8a0'];

const hash = (texto: string) => [...texto].reduce((soma, letra) => (soma * 31 + letra.charCodeAt(0)) >>> 0, 7);

/** Texto branco ou escuro, o que ler melhor em cima da cor do departamento. */
function corDoTexto(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminancia > 0.32 ? '#141414' : '#ffffff';
}

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// ---- Peças 3D ----

const Caixa: React.FC<{ w: number; h: number; d: number; lado: string; topo: React.ReactNode; topoStyle?: React.CSSProperties; topoProps?: Record<string, string> }> = ({ w, h, d, lado, topo, topoStyle, topoProps }) => {
  const face: React.CSSProperties = { position: 'absolute', background: lado, backfaceVisibility: 'visible' };
  return (
    <>
      <div style={{ ...face, left: 0, top: h - d / 2, width: w, height: d, transform: `translateZ(${d / 2}px) rotateX(-90deg)` }} />
      <div style={{ ...face, left: 0, top: -d / 2, width: w, height: d, transform: `translateZ(${d / 2}px) rotateX(-90deg)` }} />
      <div style={{ ...face, left: -d / 2, top: 0, width: d, height: h, transform: `translateZ(${d / 2}px) rotateY(90deg)` }} />
      <div style={{ ...face, left: w - d / 2, top: 0, width: d, height: h, transform: `translateZ(${d / 2}px) rotateY(90deg)` }} />
      <div {...topoProps} style={{ position: 'absolute', inset: 0, transform: `translateZ(${d}px)`, transformStyle: 'preserve-3d', ...topoStyle }}>{topo}</div>
    </>
  );
};

/** Fica de pé na planta e sempre de frente para quem olha, não importa o giro. */
const DePe: React.FC<{ x: number; y: number; z?: number; children: React.ReactNode }> = ({ x, y, z = 0, children }) => (
  <div className="org-depe" style={{ left: x, top: y, transform: `translateZ(${z}px) rotateZ(calc(var(--rz) * -1)) rotateX(calc(var(--rx) * -1))` }}>{children}</div>
);

const Funcionario: React.FC<{ pessoa: PessoaOrganograma; cor: string; arrastando: boolean; onPointerDown: (e: React.PointerEvent) => void }> = ({ pessoa, cor, arrastando, onPointerDown }) => {
  const pele = PELES[hash(pessoa.nome) % PELES.length];
  return (
    <div className="org-pessoa" data-figura="1" style={{ width: FIGURA_L, height: FIGURA_A, ['--c' as string]: cor, ['--t' as string]: corDoTexto(cor) }}>
      <DePe x={FIGURA_L / 2} y={FIGURA_A - 14}>
        <div className={`org-boneco ${arrastando ? 'org-boneco-off' : ''}`} onPointerDown={onPointerDown} role="button" tabIndex={0} aria-label={`${pessoa.nome}, arraste para outro departamento`} title="Arraste para outro departamento">
          <span className="org-nome">{pessoa.nome}</span>
          <span className="org-cabeca" style={{ ['--pele' as string]: pele }}><i className="org-capacete" /></span>
          <span className="org-tronco">{iniciais(pessoa.nome)}</span>
          <span className="org-pernas"><i /><i /></span>
        </div>
      </DePe>
      <span className="org-sombra" />
    </div>
  );
};

const CSS = `
.org-palco { perspective: 2400px; perspective-origin: 50% 35%; touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; }
.org-palco.org-gira { cursor: grabbing; }
.org-planta { position: absolute; left: 50%; top: 50%; transform-style: preserve-3d; will-change: transform; }
.org-depe { position: absolute; width: 0; height: 0; transform-style: preserve-3d; }
.org-depe > * { position: absolute; left: 0; bottom: 0; transform: translateX(-50%); }
.org-pessoa { position: relative; transform-style: preserve-3d; flex: none; }
.org-sombra { position: absolute; left: 50%; bottom: 6px; width: 38px; height: 16px; margin-left: -19px; border-radius: 50%; background: rgba(0,0,0,.28); filter: blur(2px); }
.org-boneco { display: flex; flex-direction: column; align-items: center; width: 72px; cursor: grab; touch-action: none; outline: none; transform-origin: 50% 100%; transition: transform 160ms cubic-bezier(.23,1,.32,1); animation: org-entra 260ms cubic-bezier(.23,1,.32,1); }
.org-boneco:hover, .org-boneco:focus-visible { transform: translateY(-6px) scale(1.06); }
.org-boneco:active { transform: translateY(-2px) scale(.97); }
.org-boneco-off { opacity: .25; }
.org-nome { font: 700 10.5px/1 system-ui, sans-serif; background: rgba(255,255,255,.96); color: #141414; padding: 3px 6px; border-radius: 6px; max-width: 92px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 1px 4px rgba(0,0,0,.3); border-bottom: 2px solid var(--c); }
.org-cabeca { position: relative; width: 22px; height: 22px; margin-top: 4px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--pele) 70%, white), var(--pele) 60%, color-mix(in srgb, var(--pele) 75%, black)); z-index: 1; }
.org-capacete { position: absolute; left: -3px; top: -6px; width: 28px; height: 14px; border-radius: 14px 14px 2px 2px; background: linear-gradient(180deg, color-mix(in srgb, var(--c) 55%, white), var(--c)); box-shadow: 0 2px 0 color-mix(in srgb, var(--c) 60%, black); }
.org-tronco { display: grid; place-items: center; width: 36px; height: 30px; margin-top: -3px; border-radius: 13px 13px 6px 6px; background: linear-gradient(160deg, color-mix(in srgb, var(--c) 65%, white), var(--c) 55%, color-mix(in srgb, var(--c) 75%, black)); color: var(--t); font: 800 11px/1 system-ui, sans-serif; box-shadow: inset 0 -3px 0 rgba(0,0,0,.18); }
.org-pernas { display: flex; gap: 4px; }
.org-pernas i { width: 12px; height: 12px; background: #27272a; border-radius: 0 0 4px 4px; }
.org-placa { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 10px; background: var(--c); color: var(--t); font: 800 14px/1 system-ui, sans-serif; white-space: nowrap; box-shadow: 0 4px 14px rgba(0,0,0,.35); pointer-events: none; transition: transform 180ms cubic-bezier(.23,1,.32,1); transform-origin: 50% 100%; }
.org-placa b { display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: rgba(0,0,0,.22); font-size: 12px; }
.org-placa-on { transform: scale(1.15); }
.org-placa::after { content: ''; position: absolute; left: 50%; bottom: -6px; margin-left: -6px; border: 6px solid transparent; border-bottom: 0; border-top-color: var(--c); }
@keyframes org-entra { from { opacity: 0; transform: translateY(-16px) scale(.9); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .org-boneco { animation: none; transition: none; } }
`;

export const OrganogramaFabrica: React.FC = () => {
  const [dados, setDados] = useState<OrganogramaDados | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [rz, setRz] = useState(-32);
  const [rx, setRx] = useState(54);
  const [zoom, setZoom] = useState(1);
  const [girando, setGirando] = useState(false);
  const [destaque, setDestaque] = useState<DepartamentoId | null>(null);
  const [arraste, setArraste] = useState<{ id: string; x: number; y: number; sobre: DepartamentoId | null } | null>(null);
  const [tamanho, setTamanho] = useState({ w: 1000, h: 640 });
  const palcoRef = useRef<HTMLDivElement>(null);
  const vista = useRef({ rz: -32, rx: 54, zoom: 1 });
  const quadro = useRef(0);
  vista.current = { rz, rx, zoom };

  const porId = useMemo(() => new Map(DEPARTAMENTOS.map((d) => [d.id, d] as const)), []);
  const pessoas = dados?.pessoas ?? [];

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

  // ---- Câmera ----

  useEffect(() => {
    const el = palcoRef.current;
    if (!el) return;
    const medir = () => setTamanho({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => limitar(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.5, 2.4));
    };
    el.addEventListener('wheel', roda, { passive: false });
    return () => { observador.disconnect(); el.removeEventListener('wheel', roda); cancelAnimationFrame(quadro.current); };
  }, [dados !== null]);

  const irPara = (alvo: { rz?: number; rx?: number; zoom?: number }) => {
    cancelAnimationFrame(quadro.current);
    const de = { ...vista.current };
    const para = { rz: alvo.rz ?? de.rz, rx: alvo.rx ?? de.rx, zoom: alvo.zoom ?? de.zoom };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setRz(para.rz); setRx(para.rx); setZoom(para.zoom); return; }
    const inicio = performance.now();
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / 320);
      const e = 1 - (1 - t) ** 4;
      setRz(de.rz + (para.rz - de.rz) * e);
      setRx(de.rx + (para.rx - de.rx) * e);
      setZoom(de.zoom + (para.zoom - de.zoom) * e);
      if (t < 1) quadro.current = requestAnimationFrame(passo);
    };
    quadro.current = requestAnimationFrame(passo);
  };

  const iniciarGiro = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(quadro.current);
    const x0 = e.clientX, y0 = e.clientY, base = { ...vista.current };
    setGirando(true);
    const mover = (ev: PointerEvent) => {
      setRz(base.rz + (ev.clientX - x0) * 0.35);
      setRx(limitar(base.rx - (ev.clientY - y0) * 0.25, 20, 84));
    };
    const parar = () => {
      setGirando(false);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', parar);
      window.removeEventListener('pointercancel', parar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', parar);
    window.addEventListener('pointercancel', parar);
  };

  // ---- Arrastar funcionário ----

  const areaEm = (x: number, y: number): DepartamentoId | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.closest('[data-figura]')) continue;
      const area = el.closest<HTMLElement>('[data-area]');
      if (area) return area.dataset.area as DepartamentoId;
    }
    return null;
  };

  const iniciarArraste = (pessoa: PessoaOrganograma) => (e: React.PointerEvent) => {
    if (e.button !== 0 || salvando) return;
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY;
    let ativo = false;
    const andar = (ev: PointerEvent) => {
      if (!ativo && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      ativo = true;
      setArraste({ id: pessoa.id, x: ev.clientX, y: ev.clientY, sobre: areaEm(ev.clientX, ev.clientY) });
    };
    const limpar = () => {
      window.removeEventListener('pointermove', andar);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('keydown', tecla);
      setArraste(null);
    };
    const soltar = (ev: PointerEvent) => {
      const destino = ativo ? areaEm(ev.clientX, ev.clientY) : null;
      limpar();
      if (destino && destino !== pessoa.depto) void mover(pessoa.id, destino);
    };
    const cancelar = () => limpar();
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') limpar(); };
    window.addEventListener('pointermove', andar);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('keydown', tecla);
  };

  // ---- Tela ----

  if (!dados) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-sm text-zinc-500">
        {erro ? <span className="text-red-600">{erro}</span> : <><Loader2 className="h-4 w-4 animate-spin" /> Carregando o organograma…</>}
      </div>
    );
  }

  const encaixe = Math.min(tamanho.w / 1250, tamanho.h / 820);
  const escala = encaixe * zoom;
  const arrastado = arraste ? pessoas.find((p) => p.id === arraste.id) : null;
  const deptoArrastado = arrastado ? porId.get(arrastado.depto) : null;
  const sobre = arraste?.sobre ? porId.get(arraste.sobre) : null;
  const atualizado = dados.atualizadoEm ? `${new Date(dados.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${dados.atualizadoPor ? ` por ${dados.atualizadoPor}` : ''}` : null;

  const botao = 'inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-[transform,background-color] duration-150 ease-out hover:bg-white/20 active:scale-95';

  return (
    <div className="space-y-4">
      <style>{CSS}</style>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Organograma da fábrica</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {pessoas.length} funcionários em {DEPARTAMENTOS.length} departamentos. Arraste um funcionário para outra área para mudar de departamento.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-500">
          {salvando && <span className="inline-flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvando…</span>}
          {atualizado && !salvando && <span>Última mudança: {atualizado}</span>}
          <button type="button" onClick={() => void restaurar()} disabled={salvando} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-semibold text-zinc-700 transition-[transform,background-color] duration-150 hover:bg-zinc-50 active:scale-[0.97] disabled:opacity-50">
            <Undo2 className="h-3.5 w-3.5" /> Organização inicial
          </button>
        </div>
      </header>

      {erro && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">{erro}</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-[radial-gradient(ellipse_at_50%_20%,#2b2b34,#141418_70%)] shadow-xl">
          <div ref={palcoRef} className={`org-palco relative h-[560px] w-full lg:h-[calc(100vh-240px)] lg:min-h-[560px] ${girando ? 'org-gira' : ''}`} onPointerDown={iniciarGiro}>
            <div
              className="org-planta"
              style={{
                width: LARGURA,
                height: ALTURA,
                marginLeft: -LARGURA / 2,
                marginTop: -ALTURA / 2,
                transform: `scale(${escala}) rotateX(${rx}deg) rotateZ(${rz}deg)`,
                ['--rz' as string]: `${rz}deg`,
                ['--rx' as string]: `${rx}deg`,
              }}
            >
              {/* Chão da fábrica */}
              <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}>
                <Caixa
                  w={LARGURA}
                  h={ALTURA}
                  d={ESPESSURA_CHAO}
                  lado="#52525b"
                  topo={
                    <>
                      {[{ l: 290, t: 0, w: 0, h: ALTURA }, { l: 510, t: 0, w: 0, h: ALTURA }, { l: 0, t: 245, w: LARGURA, h: 0 }, { l: 0, t: 475, w: LARGURA, h: 0 }].map((r, i) => (
                        <div key={i} style={{ position: 'absolute', left: r.l, top: r.t, width: r.w, height: r.h, borderLeft: r.w === 0 ? '4px dashed rgba(250,204,21,.7)' : undefined, borderTop: r.h === 0 ? '4px dashed rgba(250,204,21,.7)' : undefined }} />
                      ))}
                    </>
                  }
                  topoStyle={{ background: 'linear-gradient(135deg,#d9dadf,#bfc1c9)', border: '6px solid #facc15', boxSizing: 'border-box' }}
                />
              </div>

              {/* Áreas */}
              {DEPARTAMENTOS.map((depto) => (
                <AreaDaPlanta
                  key={depto.id}
                  depto={depto}
                  area={AREAS[depto.id]}
                  pessoas={pessoas.filter((p) => p.depto === depto.id)}
                  aceso={destaque === depto.id || arraste?.sobre === depto.id}
                  arrastandoId={arraste?.id ?? null}
                  iniciarArraste={iniciarArraste}
                />
              ))}
            </div>

            {/* Controles da câmera */}
            <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" className={botao} title="Girar para a esquerda" aria-label="Girar para a esquerda" onClick={() => irPara({ rz: vista.current.rz - 45 })}><RotateCcw className="h-4 w-4" /></button>
              <button type="button" className={botao} title="Girar para a direita" aria-label="Girar para a direita" onClick={() => irPara({ rz: vista.current.rz + 45 })}><RotateCw className="h-4 w-4" /></button>
              <button type="button" className={botao} title="Aproximar" aria-label="Aproximar" onClick={() => irPara({ zoom: limitar(vista.current.zoom * 1.25, 0.5, 2.4) })}><ZoomIn className="h-4 w-4" /></button>
              <button type="button" className={botao} title="Afastar" aria-label="Afastar" onClick={() => irPara({ zoom: limitar(vista.current.zoom / 1.25, 0.5, 2.4) })}><ZoomOut className="h-4 w-4" /></button>
              <button type="button" className={botao} title="Vista de cima" aria-label="Vista de cima" onClick={() => irPara({ rx: 82 })}><Maximize2 className="h-4 w-4" /></button>
              <button type="button" className={`${botao} !bg-yellow-400 !text-zinc-900 hover:!bg-yellow-300`} title="Vista original" aria-label="Vista original" onClick={() => irPara({ rz: -32, rx: 54, zoom: 1 })}><Undo2 className="h-4 w-4" /></button>
            </div>
            <p className="pointer-events-none absolute bottom-3 left-4 text-[11px] text-white/50">Arraste o fundo para girar · roda do mouse para zoom</p>
          </div>
        </div>

        {/* Quem está em cada departamento */}
        <aside className="space-y-2 xl:max-h-[calc(100vh-240px)] xl:overflow-y-auto xl:pr-1">
          {DEPARTAMENTOS.map((depto) => {
            const membros = pessoas.filter((p) => p.depto === depto.id);
            return (
              <div
                key={depto.id}
                onMouseEnter={() => setDestaque(depto.id)}
                onMouseLeave={() => setDestaque(null)}
                className="rounded-xl border border-zinc-200 bg-white p-3 transition-[box-shadow,border-color] duration-150 hover:shadow-md"
                style={{ borderLeft: `6px solid ${depto.cor}`, borderColor: destaque === depto.id ? depto.cor : undefined }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-zinc-900">{depto.nome}</h2>
                  <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: depto.cor, color: corDoTexto(depto.cor) }}>
                    <Users className="h-3 w-3" /> {membros.length}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{membros.length ? membros.map((m) => m.nome).join(' · ') : 'Ninguém neste departamento.'}</p>
              </div>
            );
          })}
        </aside>
      </div>

      {/* Quem está sendo arrastado */}
      {arraste && arrastado && deptoArrastado && (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[130%]" style={{ left: arraste.x, top: arraste.y }}>
          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold shadow-2xl ring-2 ring-white transition-colors duration-150"
            style={{ background: (sobre ?? deptoArrastado).cor, color: corDoTexto((sobre ?? deptoArrastado).cor) }}
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-black/20 text-xs font-extrabold">{iniciais(arrastado.nome)}</span>
            <span>
              {arrastado.nome}
              <span className="block text-[11px] font-semibold opacity-85">{sobre ? (sobre.id === arrastado.depto ? 'Já está aqui' : `Soltar em ${sobre.nome}`) : 'Solte sobre um departamento'}</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

const AreaDaPlanta: React.FC<{
  depto: Departamento;
  area: Area;
  pessoas: PessoaOrganograma[];
  aceso: boolean;
  arrastandoId: string | null;
  iniciarArraste: (p: PessoaOrganograma) => (e: React.PointerEvent) => void;
}> = ({ depto, area, pessoas, aceso, arrastandoId, iniciarArraste }) => {
  const lado = `color-mix(in srgb, ${depto.cor} 62%, #000)`;
  return (
    <div style={{ position: 'absolute', left: area.x, top: area.y, width: area.w, height: area.h, transformStyle: 'preserve-3d', transform: `translateZ(${ESPESSURA_CHAO}px)`, ['--c' as string]: depto.cor, ['--t' as string]: corDoTexto(depto.cor) }}>
      <Caixa
        w={area.w}
        h={area.h}
        d={ESPESSURA_AREA}
        lado={lado}
        topoProps={{ 'data-area': depto.id }}
        topoStyle={{
          background: aceso ? `color-mix(in srgb, ${depto.cor} 62%, #fff)` : `color-mix(in srgb, ${depto.cor} 30%, #f4f4f5)`,
          border: `4px solid ${depto.cor}`,
          boxSizing: 'border-box',
          boxShadow: aceso ? `inset 0 0 50px ${depto.cor}` : undefined,
          transition: 'background-color 160ms ease-out, box-shadow 160ms ease-out',
        }}
        topo={
          <>
            <CenaDoDepartamento id={depto.id} />
            <PostePlaca x={area.w / 2} altura={ALTURA_POSTE} />
            <div style={{ position: 'absolute', left: 12, right: 12, bottom: 8, top: 56, display: 'flex', flexWrap: 'wrap', alignContent: 'flex-end', gap: 0, transformStyle: 'preserve-3d' }}>
              {pessoas.map((p) => (
                <Funcionario key={p.id} pessoa={p} cor={depto.cor} arrastando={arrastandoId === p.id} onPointerDown={iniciarArraste(p)} />
              ))}
            </div>
            <DePe x={area.w / 2} y={6} z={ALTURA_POSTE}>
              <div className={`org-placa ${aceso ? 'org-placa-on' : ''}`}>
                {depto.nome}<b>{pessoas.length}</b>
              </div>
            </DePe>
          </>
        }
      />
    </div>
  );
};

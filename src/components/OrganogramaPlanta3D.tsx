import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw, Undo2, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { CenaDoDepartamento, PostePlaca } from './organogramaCenas';
import { DEPARTAMENTOS, iniciais, type Departamento, type DepartamentoId, type PessoaOrganograma } from '../organograma';
import { FantasmaArraste, corDoTexto, useArrastar } from './OrganogramaArraste';

// Organograma > Planta 3D: a fábrica em 3D, com um departamento em cada área.
// Arraste um funcionário para outra área; arraste o fundo para girar a planta; a roda do mouse (ou os botões) dá zoom.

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

interface Planta3DProps {
  pessoas: readonly PessoaOrganograma[];
  destaque: DepartamentoId | null;
  salvando: boolean;
  mover: (id: string, depto: DepartamentoId) => void;
}

export const Planta3D: React.FC<Planta3DProps> = ({ pessoas, destaque, salvando, mover }) => {
  const [rz, setRz] = useState(-32);
  const [rx, setRx] = useState(54);
  const [zoom, setZoom] = useState(1);
  const [girando, setGirando] = useState(false);
  const [tamanho, setTamanho] = useState({ w: 1000, h: 640 });
  const palcoRef = useRef<HTMLDivElement>(null);
  const vista = useRef({ rz: -32, rx: 54, zoom: 1 });
  const quadro = useRef(0);
  vista.current = { rz, rx, zoom };
  const { arraste, iniciar: iniciarArraste } = useArrastar(mover, salvando);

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
  }, []);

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
    const andar = (ev: PointerEvent) => {
      setRz(base.rz + (ev.clientX - x0) * 0.35);
      setRx(limitar(base.rx - (ev.clientY - y0) * 0.25, 20, 84));
    };
    const parar = () => {
      setGirando(false);
      window.removeEventListener('pointermove', andar);
      window.removeEventListener('pointerup', parar);
      window.removeEventListener('pointercancel', parar);
    };
    window.addEventListener('pointermove', andar);
    window.addEventListener('pointerup', parar);
    window.addEventListener('pointercancel', parar);
  };

  const escala = Math.min(tamanho.w / 1250, tamanho.h / 820) * zoom;
  const botao = 'inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white transition-[transform,background-color] duration-150 ease-out hover:bg-white/20 active:scale-95';

  return (
    <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-[radial-gradient(ellipse_at_50%_20%,#2b2b34,#141418_70%)] shadow-xl">
      <div ref={palcoRef} className={`org-palco relative h-[560px] w-full lg:h-[calc(100vh-300px)] lg:min-h-[520px] ${girando ? 'org-gira' : ''}`} onPointerDown={iniciarGiro}>
        <style>{CSS}</style>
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
      <FantasmaArraste arraste={arraste} pessoas={pessoas} />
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

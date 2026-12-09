import React from 'react';
import type { DepartamentoId } from '../organograma';

// Modelos 3D da planta (empilhadeira, caminhão, máquinas, estantes...) montados só com CSS 3D, sem imagem.
// Tudo é desenhado dentro da área de cada departamento: x/y são medidos a partir do canto de trás à esquerda, z é a altura.

const sombra = (cor: string, preto: number) => `color-mix(in srgb, ${cor} ${100 - preto}%, #000)`;
const luz = (cor: string, branco: number) => `color-mix(in srgb, ${cor} ${100 - branco}%, #fff)`;
const abs = { position: 'absolute' } as const;

interface BlocoProps { x: number; y: number; w: number; l: number; a: number; z?: number; cor: string; topo?: string; children?: React.ReactNode }

/** Caixa: w no eixo x, l no eixo y, a de altura. */
const Bloco: React.FC<BlocoProps> = ({ x, y, w, l, a, z = 0, cor, topo, children }) => (
  <div style={{ ...abs, left: x, top: y, width: w, height: l, transformStyle: 'preserve-3d', transform: `translateZ(${z}px)` }}>
    <div style={{ ...abs, left: 0, top: l - a / 2, width: w, height: a, background: sombra(cor, 16), transform: `translateZ(${a / 2}px) rotateX(-90deg)` }} />
    <div style={{ ...abs, left: 0, top: -a / 2, width: w, height: a, background: sombra(cor, 38), transform: `translateZ(${a / 2}px) rotateX(-90deg)` }} />
    <div style={{ ...abs, left: -a / 2, top: 0, width: a, height: l, background: sombra(cor, 48), transform: `translateZ(${a / 2}px) rotateY(90deg)` }} />
    <div style={{ ...abs, left: w - a / 2, top: 0, width: a, height: l, background: sombra(cor, 28), transform: `translateZ(${a / 2}px) rotateY(90deg)` }} />
    <div style={{ ...abs, inset: 0, background: topo ?? luz(cor, 18), transform: `translateZ(${a}px)` }}>{children}</div>
  </div>
);

interface CilindroProps { x: number; y: number; r: number; a: number; z?: number; cor: string; eixo?: 'x' | 'y' | 'z'; lados?: number; furo?: boolean }

/** Cilindro em pé (eixo z) ou deitado (eixo x ou y). x/y é o centro da base; deitado, z é a altura do centro. */
const Cilindro: React.FC<CilindroProps> = ({ x, y, r, a, z = 0, cor, eixo = 'z', lados = 12, furo }) => {
  const largura = 2 * r * Math.tan(Math.PI / lados) + 0.6;
  const giro = eixo === 'x' ? ' rotateY(90deg)' : eixo === 'y' ? ' rotateX(-90deg)' : '';
  return (
    <div style={{ ...abs, left: x, top: y, width: 0, height: 0, transformStyle: 'preserve-3d', transform: `translateZ(${z}px)${giro}` }}>
      {Array.from({ length: lados }, (_, i) => {
        const t = (i * 360) / lados;
        const f = 0.5 + 0.5 * Math.cos(((t - 70) * Math.PI) / 180);
        return <div key={i} style={{ ...abs, left: -largura / 2, top: -a / 2, width: largura, height: a, background: sombra(cor, 12 + 42 * (1 - f)), transform: `rotateZ(${t}deg) translateY(${r}px) translateZ(${a / 2}px) rotateX(-90deg)` }} />;
      })}
      <div style={{ ...abs, left: -r, top: -r, width: 2 * r, height: 2 * r, borderRadius: '50%', background: sombra(cor, 35) }} />
      <div style={{ ...abs, left: -r, top: -r, width: 2 * r, height: 2 * r, borderRadius: '50%', background: luz(cor, 22), transform: `translateZ(${a}px)` }}>
        {furo && <i style={{ ...abs, left: '50%', top: '50%', width: r * 0.7, height: r * 0.7, marginLeft: -r * 0.35, marginTop: -r * 0.35, borderRadius: '50%', background: '#1f2937' }} />}
      </div>
    </div>
  );
};

const Grupo: React.FC<{ x: number; y: number; children: React.ReactNode }> = ({ x, y, children }) => (
  <div style={{ ...abs, left: x, top: y, width: 0, height: 0, transformStyle: 'preserve-3d' }}>{children}</div>
);

const PRETO = '#27272a';
const ACO = '#9ca3af';
const MADEIRA = '#b45309';
const EPS = '#f4f4f5';
const COR_TELHA = ['#c2410c', '#e5e7eb', '#6b7280', '#1d4ed8', '#16a34a', '#78350f'];

const Palete: React.FC<{ x: number; y: number; w?: number; l?: number; cor?: string; altura?: number }> = ({ x, y, w = 40, l = 26, cor, altura = 16 }) => (
  <Grupo x={x} y={y}>
    <Bloco x={0} y={0} w={w} l={l} a={4} z={0} cor={MADEIRA} />
    {cor && <Bloco x={1} y={1} w={w - 2} l={l - 2} a={altura} z={4} cor={cor} />}
  </Grupo>
);

// ---- Modelos ----

/** Empilhadeira de frente para +x. Ocupa cerca de 120 x 44. */
const Empilhadeira: React.FC<{ x: number; y: number; cor?: string; carga?: string }> = ({ x, y, cor = '#f59e0b', carga }) => (
  <Grupo x={x} y={y}>
    {[16, 56].flatMap((cx) => [-2, 38].map((cy) => <Cilindro key={`${cx}${cy}`} x={cx} y={cy} r={9} a={8} z={9} eixo="y" cor="#18181b" furo />))}
    <Bloco x={4} y={2} w={62} l={38} a={14} z={8} cor={cor} />
    <Bloco x={0} y={3} w={18} l={36} a={26} z={8} cor={sombra(cor, 25)} />
    <Bloco x={24} y={8} w={4} l={28} a={16} z={22} cor={PRETO} />
    <Bloco x={24} y={8} w={20} l={28} a={4} z={22} cor={PRETO} />
    {[[22, 4], [22, 38], [50, 4], [50, 38]].map(([px, py]) => <Bloco key={`${px}${py}`} x={px} y={py} w={3} l={3} a={38} z={22} cor={PRETO} />)}
    <Bloco x={20} y={2} w={34} l={40} a={3} z={60} cor={cor} />
    <Cilindro x={48} y={22} r={5} a={2} z={28} cor="#3f3f46" />
    <Bloco x={66} y={8} w={4} l={4} a={80} z={0} cor={ACO} />
    <Bloco x={66} y={32} w={4} l={4} a={80} z={0} cor={ACO} />
    <Bloco x={66} y={8} w={4} l={28} a={4} z={74} cor={ACO} />
    <Bloco x={70} y={10} w={3} l={24} a={30} z={4} cor="#52525b" />
    {[12, 27].map((fy) => <Bloco key={fy} x={73} y={fy} w={44} l={5} a={3} z={2} cor="#71717a" />)}
    {carga && <Palete x={75} y={9} w={40} l={26} cor={carga} />}
  </Grupo>
);

/** Caminhão de frente para +x. Ocupa cerca de 170 x 52. */
const Caminhao: React.FC<{ x: number; y: number; cabine?: string; bau?: string }> = ({ x, y, cabine = '#f97316', bau = '#f4f4f5' }) => (
  <Grupo x={x} y={y}>
    {[18, 40, 148].flatMap((cx) => [-2, 46].map((cy) => <Cilindro key={`${cx}${cy}`} x={cx} y={cy} r={10} a={8} z={10} eixo="y" cor="#18181b" furo />))}
    <Bloco x={0} y={2} w={172} l={48} a={5} z={10} cor="#3f3f46" />
    <Bloco x={0} y={0} w={130} l={52} a={46} z={15} cor={bau} />
    <Bloco x={0} y={0} w={130} l={52} a={6} z={55} cor={cabine} />
    <Bloco x={134} y={0} w={38} l={52} a={36} z={15} cor={cabine} />
    <Bloco x={158} y={4} w={14} l={44} a={14} z={30} cor="#93c5fd" />
    <Bloco x={170} y={6} w={3} l={10} a={6} z={17} cor="#fde047" />
    <Bloco x={170} y={36} w={3} l={10} a={6} z={17} cor="#fde047" />
  </Grupo>
);

const Estante: React.FC<{ x: number; y: number; w?: number; caixas?: string[] }> = ({ x, y, w = 78, caixas = ['#d97706', '#2563eb', '#16a34a', '#dc2626', '#a855f7', '#0891b2', '#eab308'] }) => (
  <Grupo x={x} y={y}>
    {[[0, 0], [w - 4, 0], [0, 24], [w - 4, 24]].map(([px, py]) => <Bloco key={`${px}${py}`} x={px} y={py} w={4} l={4} a={66} z={0} cor="#2563eb" />)}
    {[2, 24, 46].map((nivel, n) => (
      <React.Fragment key={nivel}>
        <Bloco x={0} y={0} w={w} l={28} a={3} z={nivel} cor="#f97316" />
        {[0, 1, 2].map((c) => <Bloco key={c} x={5 + c * ((w - 10) / 3)} y={4} w={(w - 10) / 3 - 4} l={20} a={11 + ((n + c) % 3) * 3} z={nivel + 3} cor={caixas[(n * 3 + c) % caixas.length]} />)}
      </React.Fragment>
    ))}
  </Grupo>
);

const Bobina: React.FC<{ x: number; y: number; cor: string }> = ({ x, y, cor }) => <Cilindro x={x} y={y} r={15} a={26} cor={cor} lados={14} furo />;

const Mesa: React.FC<{ x: number; y: number; w?: number; l?: number; alt?: number }> = ({ x, y, w = 120, l = 50, alt = 26 }) => (
  <Grupo x={x} y={y}>
    {[[2, 2], [w - 6, 2], [2, l - 6], [w - 6, l - 6]].map(([px, py]) => <Bloco key={`${px}${py}`} x={px} y={py} w={4} l={4} a={alt} z={0} cor="#52525b" />)}
    <Bloco x={0} y={0} w={w} l={l} a={4} z={alt} cor={ACO} />
  </Grupo>
);

// ---- Cenas por departamento ----

const Cena: Record<DepartamentoId, React.FC> = {
  encarregado: () => (
    <>
      <Mesa x={24} y={26} w={78} l={36} alt={24} />
      <Bloco x={30} y={30} w={20} l={26} a={20} z={0} cor="#a8a29e" />
      <Bloco x={62} y={36} w={22} l={3} a={14} z={28} cor="#0f172a" topo="#38bdf8" />
      <Bloco x={70} y={37} w={6} l={4} a={4} z={28} cor={PRETO} />
      <Bloco x={86} y={34} w={8} l={14} a={10} z={28} cor="#e5e7eb" />
      <Bloco x={62} y={70} w={26} l={26} a={4} z={16} cor="#dc2626" />
      <Bloco x={62} y={92} w={26} l={4} a={24} z={16} cor="#dc2626" />
      <Bloco x={73} y={80} w={4} l={4} a={16} z={0} cor={PRETO} />
      <Bloco x={140} y={22} w={44} l={3} a={36} z={12} cor={EPS} topo="#fef08a" />
      <Bloco x={142} y={22} w={3} l={3} a={12} z={0} cor={ACO} />
      <Bloco x={180} y={22} w={3} l={3} a={12} z={0} cor={ACO} />
      <Cilindro x={166} y={82} r={8} a={12} cor="#92400e" />
      <Cilindro x={166} y={82} r={12} a={16} z={12} cor="#16a34a" lados={8} />
    </>
  ),
  'corte-forro': () => (
    <>
      <Mesa x={14} y={36} w={150} l={44} alt={22} />
      {[0, 1, 2].map((i) => <Bloco key={i} x={24 + i * 4} y={42 + i} w={110} l={30} a={2} z={26 + i * 2} cor={COR_TELHA[i % 2 ? 1 : 0]} />)}
      {[34, 80].map((py) => <Bloco key={py} x={70} y={py} w={8} l={8} a={64} z={0} cor="#2563eb" />)}
      <Bloco x={68} y={34} w={12} l={54} a={10} z={64} cor="#1d4ed8" />
      <Bloco x={72} y={38} w={3} l={46} a={8} z={54} cor="#e5e7eb" />
      <Palete x={184} y={34} w={58} l={44} />
      {[0, 1, 2, 3].map((i) => <Bloco key={i} x={186} y={36} w={54} l={40} a={4} z={4 + i * 4} cor={i % 2 ? '#fde68a' : EPS} />)}
    </>
  ),
  pintura: () => (
    <>
      <Bloco x={20} y={18} w={130} l={78} a={56} z={0} cor="#be185d" />
      <Bloco x={38} y={97} w={94} l={2} a={40} z={0} cor="#0f172a" topo="#0f172a" />
      <Bloco x={40} y={97} w={90} l={2} a={4} z={40} cor="#fde047" />
      <Cilindro x={128} y={36} r={8} a={36} z={56} cor={ACO} />
      <Bloco x={168} y={22} w={150} l={60} a={44} z={0} cor="#6b7280" />
      <Bloco x={176} y={81} w={60} l={2} a={24} z={0} cor="#f97316" />
      <Cilindro x={300} y={40} r={8} a={36} z={44} cor={ACO} />
      <Bloco x={248} y={81} w={14} l={2} a={14} z={14} cor="#22c55e" />
      {['#f4f4f5', '#16a34a', '#78350f', '#6b7280'].map((cor, i) => <Bobina key={cor} x={350 + i * 36} y={34} cor={cor} />)}
      {['#1d4ed8', '#c2410c', '#18181b', '#f97316'].map((cor, i) => <Bobina key={cor} x={366 + i * 36} y={72} cor={cor} />)}
      {['#ec4899', '#facc15', '#22c55e'].map((cor, i) => <Cilindro key={cor} x={348 + i * 14} y={104} r={5} a={10} cor={cor} lados={10} />)}
    </>
  ),
  'colagem-eps': () => (
    <>
      <Mesa x={14} y={26} w={124} l={52} />
      <Bloco x={22} y={32} w={104} l={40} a={9} z={30} cor={EPS} />
      <Bloco x={22} y={32} w={104} l={40} a={3} z={39} cor="#16a34a" />
      <Mesa x={160} y={26} w={124} l={52} />
      <Bloco x={168} y={32} w={104} l={40} a={9} z={30} cor={EPS} />
      <Bloco x={168} y={32} w={104} l={40} a={3} z={39} cor="#c2410c" />
      <Cilindro x={322} y={44} r={11} a={32} cor="#2563eb" />
      <Cilindro x={348} y={44} r={11} a={32} cor="#facc15" />
      <Cilindro x={335} y={72} r={11} a={32} cor="#2563eb" />
      {[0, 1, 2].map((i) => <Bloco key={i} x={400 + (i % 2) * 3} y={20} w={84} l={52} a={16} z={i * 16} cor={EPS} />)}
      <Palete x={496} y={30} w={44} l={30} cor="#e5e7eb" altura={20} />
    </>
  ),
  'maquina-eps': () => (
    <>
      <Bloco x={12} y={18} w={100} l={66} a={52} z={0} cor="#7c3aed" />
      <Bloco x={20} y={77} w={38} l={2} a={22} z={20} cor="#0f172a" />
      {['#22c55e', '#facc15', '#ef4444'].map((cor, i) => <Bloco key={cor} x={24 + i * 9} y={77} w={6} l={3} a={5} z={36} cor={cor} />)}
      <Bloco x={66} y={4} w={34} l={14} a={10} z={52} cor="#4c1d95" />
      <Cilindro x={160} y={44} r={18} a={66} cor={EPS} lados={14} />
      <Cilindro x={160} y={44} r={6} a={12} z={66} cor="#9ca3af" />
      <Cilindro x={136} y={44} r={3} a={50} z={24} eixo="x" cor={ACO} lados={8} />
      <Bloco x={120} y={92} w={52} l={28} a={26} z={0} cor={EPS} />
      <Bloco x={176} y={96} w={22} l={22} a={14} z={0} cor={EPS} />
    </>
  ),
  almoxarifado: () => (
    <>
      <Estante x={14} y={18} />
      <Estante x={106} y={18} caixas={['#16a34a', '#dc2626', '#eab308', '#2563eb']} />
      <Palete x={196} y={30} w={44} l={34} cor="#d97706" altura={22} />
      <Bloco x={200} y={34} w={18} l={26} a={20} z={26} cor="#2563eb" />
      <Cilindro x={226} y={50} r={9} a={22} z={26} cor="#dc2626" lados={10} />
    </>
  ),
  empilhadeira: () => (
    <>
      <Empilhadeira x={20} y={36} carga="#c2410c" />
      <Palete x={176} y={30} w={56} l={36} cor="#6b7280" altura={22} />
      <Palete x={182} y={74} w={44} l={30} cor="#e5e7eb" altura={14} />
    </>
  ),
  logistica: () => (
    <>
      <Caminhao x={20} y={26} />
      <Palete x={220} y={22} w={46} l={36} cor="#c2410c" altura={24} />
      <Palete x={276} y={22} w={46} l={36} cor="#e5e7eb" altura={24} />
      <Palete x={220} y={66} w={46} l={36} cor="#6b7280" altura={24} />
      <Palete x={276} y={66} w={46} l={36} cor="#1d4ed8" altura={24} />
      <Empilhadeira x={370} y={34} cor="#facc15" carga="#16a34a" />
      <Caminhao x={540} y={26} cabine="#2563eb" bau="#fde68a" />
    </>
  ),
};

/** O que fica no chão de cada área. É só enfeite: soltar um funcionário em cima conta como soltar na área. */
export const CenaDoDepartamento: React.FC<{ id: DepartamentoId }> = ({ id }) => {
  const Conteudo = Cena[id];
  return <div style={{ ...abs, inset: 0, transformStyle: 'preserve-3d' }}><Conteudo /></div>;
};

/** Poste que segura a placa do departamento, no fundo da área. */
export const PostePlaca: React.FC<{ x: number; altura: number }> = ({ x, altura }) => <Bloco x={x - 2} y={4} w={4} l={4} a={altura} z={0} cor="#3f3f46" />;

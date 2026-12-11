import React, { useEffect } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import type { StatusPagamento } from '../../credix/dados';

// Peças visuais que as telas do Credix dividem.

export const Cartao: React.FC<React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'article' | 'div' }> = ({ as: Tag = 'section', className = '', ...resto }) => (
  <Tag className={`rounded-2xl bg-white ring-1 ring-black/[0.06] ${className}`} {...(resto as object)} />
);

export const Titulo: React.FC<{ titulo: string; descricao?: React.ReactNode; acoes?: React.ReactNode }> = ({ titulo, descricao, acoes }) => (
  <header className="flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <h1 className="text-xl font-bold tracking-tight">{titulo}</h1>
      {descricao && <p className="mt-0.5 text-xs text-[#66635d]">{descricao}</p>}
    </div>
    {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
  </header>
);

const TONS = {
  verde: 'bg-emerald-100 text-emerald-700', ambar: 'bg-amber-100 text-amber-700', azul: 'bg-blue-100 text-blue-700',
  roxo: 'bg-violet-100 text-violet-700', vermelho: 'bg-red-100 text-red-700', cinza: 'bg-[#f3f2ef] text-[#66635d]',
} as const;
export type Tom = keyof typeof TONS;

export const Indicador: React.FC<{ rotulo: string; valor: React.ReactNode; legenda?: React.ReactNode; tom: Tom; icone: React.ReactNode }> = ({ rotulo, valor, legenda, tom, icone }) => (
  <Cartao as="article" className="flex items-start gap-3 p-4">
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONS[tom]}`} aria-hidden="true">{icone}</span>
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wide text-[#66635d]">{rotulo}</p>
      <p className="truncate text-lg font-bold tabular-nums">{valor}</p>
      {legenda && <p className="text-[11px] text-[#9a978f]">{legenda}</p>}
    </div>
  </Cartao>
);

export const Pilula: React.FC<{ tom: Tom; children: React.ReactNode; icone?: 'ok' | 'nao' | 'relogio' }> = ({ tom, children, icone }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${TONS[tom]}`}>
    {icone === 'ok' && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
    {icone === 'nao' && <X className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
    {icone === 'relogio' && <Clock className="h-3 w-3" aria-hidden="true" />}
    {children}
  </span>
);

export const PilulaPago: React.FC<{ pago: boolean; vencido?: boolean }> = ({ pago, vencido }) => (
  pago ? <Pilula tom="verde" icone="ok">Pago</Pilula> : <Pilula tom="vermelho" icone="nao">{vencido ? 'Vencido' : 'Não pago'}</Pilula>
);

export const STATUS_PAGAMENTO: Record<StatusPagamento, { tom: Tom; icone: 'ok' | 'nao' | 'relogio'; nome: string }> = {
  approved: { tom: 'verde', icone: 'ok', nome: 'Aprovado' }, pending: { tom: 'ambar', icone: 'relogio', nome: 'Pendente' },
  rejected: { tom: 'vermelho', icone: 'nao', nome: 'Recusado' }, cancelled: { tom: 'cinza', icone: 'nao', nome: 'Cancelado' },
};
export const PilulaPagamento: React.FC<{ status: StatusPagamento }> = ({ status }) => {
  const s = STATUS_PAGAMENTO[status];
  return <Pilula tom={s.tom} icone={s.icone}>{s.nome}</Pilula>;
};

export const botao = {
  primario: 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-xs font-bold text-[#141414] transition active:scale-[0.97] disabled:opacity-40',
  escuro: 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#141414] px-4 py-2 text-xs font-bold text-white transition active:scale-[0.97] disabled:opacity-40',
  suave: 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ring-1 ring-black/10 transition hover:bg-[#f3f2ef] active:scale-[0.97] disabled:opacity-40',
  perigo: 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50 active:scale-[0.97] disabled:opacity-40',
  pequeno: '!px-2.5 !py-1.5 !text-[11px]',
};
export const campo = 'mt-1 block w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm font-normal text-[#141414] outline-none focus:border-yellow-500';
export const rotulo = 'block text-[11px] font-bold text-[#66635d]';

export const Modal: React.FC<{ titulo: string; aoFechar: () => void; children: React.ReactNode; largura?: string }> = ({ titulo, aoFechar, children, largura = 'max-w-lg' }) => {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`max-h-[92vh] w-full ${largura} overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-lg p-1.5 text-[#66635d] hover:bg-[#f3f2ef]"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Paginacao: React.FC<{ pagina: number; paginas: number; total: number; porPagina: number; aoMudar: (p: number) => void }> = ({ pagina, paginas, total, porPagina, aoMudar }) => {
  const de = total ? (pagina - 1) * porPagina + 1 : 0, ate = Math.min(total, pagina * porPagina);
  const numeros = Array.from({ length: paginas }, (_, i) => i + 1).filter((n) => n === 1 || n === paginas || Math.abs(n - pagina) <= 2);
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] px-4 py-3 text-xs text-[#66635d]">
      <span>Mostrando {de} a {ate} de {total} registros</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Página anterior" disabled={pagina === 1} onClick={() => aoMudar(pagina - 1)} className="rounded-md p-1.5 ring-1 ring-black/10 disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" /></button>
        {numeros.map((n, i) => (
          <React.Fragment key={n}>
            {i > 0 && n - numeros[i - 1] > 1 && <span aria-hidden="true">…</span>}
            <button type="button" aria-current={n === pagina ? 'page' : undefined} onClick={() => aoMudar(n)} className={`min-w-7 rounded-md px-2 py-1 font-bold ${n === pagina ? 'bg-[#141414] text-white' : 'ring-1 ring-black/10'}`}>{n}</button>
          </React.Fragment>
        ))}
        <button type="button" aria-label="Próxima página" disabled={pagina === paginas} onClick={() => aoMudar(pagina + 1)} className="rounded-md p-1.5 ring-1 ring-black/10 disabled:opacity-30"><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </footer>
  );
};

export const Vazio: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="rounded-2xl bg-white p-8 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">{children}</p>
);

export const BarraDeProgresso: React.FC<{ pct: number; verde?: boolean; grande?: boolean }> = ({ pct, verde, grande }) => (
  <div className={`overflow-hidden rounded-full bg-[#e8e6e1] ${grande ? 'h-3' : 'h-1.5'}`} aria-hidden="true">
    <div className={`h-full rounded-full transition-[width] duration-300 ${verde ? 'bg-emerald-500' : 'bg-yellow-400'}`} style={{ width: `${pct}%` }} />
  </div>
);

/** Menu "⋯" de uma linha: fecha ao clicar fora. */
export const MenuDeAcoes: React.FC<{ rotulo: string; itens: { nome: string; aoClicar: () => void; perigo?: boolean }[] }> = ({ rotulo: nome, itens }) => {
  const [aberto, setAberto] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  return (
    <div ref={ref} className="relative inline-block text-left">
      <button type="button" aria-label={nome} aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} className="rounded-md p-1.5 text-[#66635d] hover:bg-[#f3f2ef]">
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true"><circle cx="12" cy="5" r="1.8" fill="currentColor" /><circle cx="12" cy="12" r="1.8" fill="currentColor" /><circle cx="12" cy="19" r="1.8" fill="currentColor" /></svg>
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-52 rounded-xl bg-white p-1 shadow-xl ring-1 ring-black/10">
          {itens.map((i) => (
            <button key={i.nome} type="button" role="menuitem" onClick={() => { setAberto(false); i.aoClicar(); }} className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[#f3f2ef] ${i.perigo ? 'text-red-700' : ''}`}>{i.nome}</button>
          ))}
        </div>
      )}
    </div>
  );
};

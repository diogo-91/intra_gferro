import React, { useState } from 'react';
import { DEPARTAMENTOS, iniciais, type DepartamentoId, type PessoaOrganograma } from '../organograma';

// Peças que as visões do organograma (árvore, departamentos, equipe e planta 3D) dividem:
// a cor do texto sobre a cor do departamento e o "pegar e soltar" de um funcionário.

export const departamentoPorId = new Map(DEPARTAMENTOS.map((d) => [d.id, d] as const));

/** Texto branco ou escuro, o que ler melhor em cima da cor do departamento. */
export function corDoTexto(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? '#141414' : '#ffffff';
}

/** O departamento que está sob o ponto da tela (quem tem data-area), ignorando os próprios bonecos 3D. */
export function areaEm(x: number, y: number): DepartamentoId | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest('[data-figura]')) continue;
    const area = el.closest<HTMLElement>('[data-area]');
    if (area) return area.dataset.area as DepartamentoId;
  }
  return null;
}

export interface Arraste { id: string; x: number; y: number; sobre: DepartamentoId | null }

/** Pegar um funcionário e soltá-lo sobre outro departamento. Esc cancela; um clique sem mover não faz nada. */
export function useArrastar(mover: (id: string, depto: DepartamentoId) => void, bloqueado: boolean) {
  const [arraste, setArraste] = useState<Arraste | null>(null);

  const iniciar = (pessoa: PessoaOrganograma) => (e: React.PointerEvent) => {
    if (e.button !== 0 || bloqueado) return;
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
      window.removeEventListener('pointercancel', limpar);
      window.removeEventListener('keydown', tecla);
      setArraste(null);
    };
    const soltar = (ev: PointerEvent) => {
      const destino = ativo ? areaEm(ev.clientX, ev.clientY) : null;
      limpar();
      if (destino && destino !== pessoa.depto) mover(pessoa.id, destino);
    };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') limpar(); };
    window.addEventListener('pointermove', andar);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', limpar);
    window.addEventListener('keydown', tecla);
  };

  return { arraste, iniciar };
}

/** O cartãozinho que acompanha o mouse enquanto alguém é arrastado. */
export const FantasmaArraste: React.FC<{ arraste: Arraste | null; pessoas: readonly PessoaOrganograma[] }> = ({ arraste, pessoas }) => {
  const pessoa = arraste ? pessoas.find((p) => p.id === arraste.id) : null;
  if (!arraste || !pessoa) return null;
  const atual = departamentoPorId.get(pessoa.depto)!;
  const sobre = arraste.sobre ? departamentoPorId.get(arraste.sobre) : null;
  const cor = (sobre ?? atual).cor;
  return (
    <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[130%]" style={{ left: arraste.x, top: arraste.y }}>
      <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold shadow-2xl ring-2 ring-white transition-colors duration-150" style={{ background: cor, color: corDoTexto(cor) }}>
        <span className="grid h-7 w-7 place-items-center rounded-full bg-black/20 text-xs font-extrabold">{iniciais(pessoa.nome)}</span>
        <span>
          {pessoa.nome}
          <span className="block text-[11px] font-semibold opacity-85">{sobre ? (sobre.id === pessoa.depto ? 'Já está aqui' : `Soltar em ${sobre.nome}`) : 'Solte sobre um departamento'}</span>
        </span>
      </div>
    </div>
  );
};

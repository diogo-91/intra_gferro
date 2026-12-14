import React, { useState } from 'react';
import { ComissoesFabrica } from './ComissoesFabrica';
import { ComissoesLojas } from './ComissoesLojas';

const VISOES = [['planilhas', 'Planilhas das lojas'], ['nomus', 'Calculado do Nomus']] as const;

/** Financeiro > Comissões: os valores das planilhas das lojas; o cálculo pelo Nomus fica na segunda aba. */
export const Comissoes: React.FC = () => {
  const [visao, setVisao] = useState<(typeof VISOES)[number][0]>('planilhas');
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Origem das comissões" className="inline-flex rounded-xl border border-neutral-200 bg-white p-1">
        {VISOES.map(([id, rotulo]) => (
          <button key={id} type="button" onClick={() => setVisao(id)} aria-pressed={visao === id} className={`rounded-lg px-4 py-1.5 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 ${visao === id ? 'bg-yellow-300 text-neutral-900' : 'text-neutral-600 hover:bg-yellow-50'}`}>{rotulo}</button>
        ))}
      </div>
      {visao === 'nomus' ? <ComissoesFabrica /> : <ComissoesLojas />}
    </div>
  );
};

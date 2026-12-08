import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Check, Layers, ListChecks, Wallet, Weight } from 'lucide-react';
import { dataBr, diaCurto, moeda, nomeDoDia, num, type ProgramacaoDoMes, type SetorId } from '../programacaoProducao';
import type { AndamentoDoPedido, Bolinha } from '../utils/andamentoPedidos';

// Dashboard > Programação Status: a lista de cada dia com uma bolinha por setor, para ver onde cada pedido está.

const COLUNAS: { id: SetorId; nome: string }[] = [
  { id: 'corte', nome: 'Corte' },
  { id: 'corteForro', nome: 'Forro' },
  { id: 'pintura', nome: 'Pintura' },
  { id: 'colagem', nome: 'Colagem' },
  { id: 'expedicao', nome: 'Exp.' },
  { id: 'logistica', nome: 'Log.' },
];

const BOLINHAS: Record<Bolinha, { nome: string; classe: string }> = {
  ok: { nome: 'Feito', classe: 'bg-[#16a34a] text-white' },
  andamento: { nome: 'Em processo', classe: 'bg-[#facc15] ring-1 ring-inset ring-[#ca8a04]' },
  nao: { nome: 'Não começou', classe: 'bg-[#d9d8d3] ring-1 ring-inset ring-[#bdbbb4]' },
};

const Ponto: React.FC<{ bolinha: Bolinha; rotulo: string }> = ({ bolinha, rotulo }) => (
  <span role="img" aria-label={rotulo} title={rotulo} className={`inline-flex h-4 w-4 items-center justify-center rounded-full align-middle [print-color-adjust:exact] ${BOLINHAS[bolinha].classe}`}>
    {bolinha === 'ok' && <Check className="h-3 w-3" strokeWidth={4} aria-hidden="true" />}
  </span>
);

interface Props {
  dados: ProgramacaoDoMes;
  semanaSel: number;
  diaSel: number;
  aoEscolher: (semana: number, dia: number) => void;
  /** `pedidos` null = ainda sem resposta do Apontamento. */
  fabrica: { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean };
  destaque: { dia: string; numero: number; vez: number } | null;
}

export const ProgramacaoStatus: React.FC<Props> = ({ dados, semanaSel, diaSel, aoEscolher, fabrica, destaque }) => {
  const semana = dados.semanas[semanaSel];
  // Índice negativo é o corte de sábado escolhido na Programação: aqui vale o dia de produção dele.
  const indice = diaSel < 0 ? -diaSel - 1 : diaSel;
  const dia = semana?.dias[indice];

  const linhaDestacada = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (destaque) linhaDestacada.current?.scrollIntoView({ block: 'center' });
  }, [destaque?.vez]);

  if (!semana || !dia) return <p className="rounded-xl bg-white px-4 py-6 text-sm text-[#66635d]">Não há semanas a programar neste mês.</p>;

  const semRoteiro = dia.pedidos.some((p) => fabrica.pedidos?.[p.numero] && !fabrica.pedidos[p.numero].porSetor);
  const totais = [
    { rotulo: 'Total de pedidos', valor: num(dia.pedidos.length), Icone: ListChecks },
    { rotulo: 'Metragem total', valor: `${num(dia.pedidos.reduce((t, p) => t + p.m2, 0), 2)} m²`, Icone: Layers },
    { rotulo: 'Toneladas', valor: `${num(dia.pedidos.reduce((t, p) => t + p.bobinaKg, 0) / 1000, 2)} t`, Icone: Weight },
    { rotulo: 'Total recebível', valor: moeda(dia.pedidos.reduce((t, p) => t + p.aReceberNoDia, 0)), Icone: Wallet },
  ];

  return (
    <div className="space-y-3">
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-[#e9e8e4] p-1 print:hidden" aria-label="Semanas">
        {dados.semanas.map((s, i) => (
          <button key={s.nome} type="button" aria-pressed={i === semanaSel} onClick={() => aoEscolher(i, 0)} className={`min-w-[150px] flex-1 shrink-0 rounded-lg px-4 py-1.5 text-left text-sm transition-colors ${i === semanaSel ? 'bg-[#141414] text-white' : 'hover:bg-white/70'}`}>
            <b className="block">{s.nome.split(' (')[0]}</b>
            <span className={`block text-xs ${i === semanaSel ? 'text-neutral-400' : 'text-[#66635d]'}`}>{s.nome.match(/\((.*)\)/)?.[1]}</span>
          </button>
        ))}
      </nav>
      <div className="flex gap-2 overflow-x-auto p-0.5 print:hidden" aria-label="Dias">
        {semana.dias.map((d, i) => (
          <button key={d.dia} type="button" aria-pressed={i === indice} onClick={() => aoEscolher(semanaSel, i)} className={`min-w-[130px] flex-1 rounded-xl border px-3 py-2 text-left text-sm ${i === indice ? 'border-yellow-400 bg-[#fffbea] ring-1 ring-yellow-400' : 'border-[#e6e5e1] bg-white hover:border-[#c9c7c0]'}`}>
            <b className="block">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</b>
            <span className="block text-xs text-[#66635d]">{d.pedidos.length} pedidos</span>
          </button>
        ))}
      </div>

      {fabrica.falhou && !fabrica.pedidos && (
        <p className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> Sem contato com o Apontamento: não há como mostrar os setores agora.</p>
      )}
      {semRoteiro && (
        <p className="flex items-center gap-2 rounded-xl bg-[#fffbea] px-4 py-3 text-sm text-[#6b5200] ring-1 ring-yellow-400/40"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> O Apontamento ainda não está enviando os setores. Atualize (deploy) o Apontamento.</p>
      )}

      <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <h2 className="text-sm font-bold">Produção e logística de {nomeDoDia(dia.dia).toLowerCase()}, {dataBr(dia.dia)} <span className="font-medium text-[#66635d]">· carga em {diaCurto(dia.carrega)}</span></h2>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {(Object.keys(BOLINHAS) as Bolinha[]).map((b) => (
              <li key={b} className="flex items-center gap-1.5"><Ponto bolinha={b} rotulo={BOLINHAS[b].nome} /> {BOLINHAS[b].nome}</li>
            ))}
            <li className="text-[#66635d]">– não passa pelo setor</li>
          </ul>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="bg-[#141414] text-[11px] text-white [print-color-adjust:exact]">
              <tr>
                {['Pedido', 'Cliente', 'Produto'].map((c) => <th key={c} rowSpan={2} className="px-2 py-2 first:pl-5">{c}</th>)}
                <th rowSpan={2} className="px-2 py-2 text-right">Metragem (m²)</th>
                <th rowSpan={2} className="px-2 py-2 text-right">Toneladas</th>
                <th rowSpan={2} className="px-2 py-2">Entrega</th>
                <th rowSpan={2} className="px-2 py-2">Rota</th>
                <th rowSpan={2} className="px-2 py-2 text-right">Recebível</th>
                <th colSpan={COLUNAS.length} className="bg-yellow-400 px-2 py-1 text-center font-bold text-[#141414]">Status de produção e logística</th>
              </tr>
              <tr>
                {COLUNAS.map((c) => <th key={c.id} className="w-[62px] border-t border-white/10 px-1 py-1.5 text-center">{c.nome}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeeeb]">
              {dia.pedidos.map((p) => {
                const andamento = fabrica.pedidos?.[p.numero];
                const marcado = destaque?.dia === dia.dia && destaque.numero === p.numero;
                return (
                  <tr key={p.codigo} ref={marcado ? linhaDestacada : undefined} className={`even:bg-[#f9f9f7] ${marcado ? 'outline outline-2 -outline-offset-2 outline-[#141414]' : ''}`}>
                    <td className="whitespace-nowrap px-2 py-1.5 pl-5 font-bold">
                      {p.codigo}
                      {p.parte && <span className="ml-1 rounded bg-[#f59a14] px-1 py-px text-[9px] font-bold text-white">PARTE {p.parte.numero}/{p.parte.de}</span>}
                    </td>
                    <td className="max-w-[170px] truncate px-2 py-1.5" title={p.cliente}>{p.cliente}</td>
                    <td className="max-w-[170px] truncate px-2 py-1.5" title={`${p.perfil} · ${p.cor}`}>{[p.perfil, p.cor].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{num(p.m2, 2)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{num(p.bobinaKg / 1000, 2)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5">{dataBr(p.prazo)}</td>
                    <td className="max-w-[150px] truncate px-2 py-1.5" title={p.cidade}>{[p.rotaNumero, p.cidade].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{p.aReceberNoDia > 0 ? num(p.aReceberNoDia, 2) : <span className="text-[#9a978f]">—</span>}</td>
                    {fabrica.pedidos && !andamento ? (
                      <td colSpan={COLUNAS.length} className="border-l border-[#efeeeb] px-2 py-1.5 text-center text-[#9a978f]">sem ordem de produção</td>
                    ) : COLUNAS.map((c, i) => {
                      const bolinha = andamento?.porSetor?.[c.id];
                      return (
                        <td key={c.id} className={`px-1 py-1.5 text-center ${i === 0 ? 'border-l border-[#efeeeb]' : ''}`}>
                          {bolinha ? <Ponto bolinha={bolinha} rotulo={`${c.nome}: ${BOLINHAS[bolinha].nome.toLowerCase()}`} /> : <span className="text-[#bdbbb4]">–</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {dia.pedidos.length === 0 && <tr><td colSpan={8 + COLUNAS.length} className="px-5 py-4 text-[#66635d]">Nenhum pedido neste dia.</td></tr>}
            </tbody>
          </table>
        </div>

        <dl className="grid grid-cols-2 gap-px bg-[#333] [print-color-adjust:exact] lg:grid-cols-4">
          {totais.map(({ rotulo, valor, Icone }) => (
            <div key={rotulo} className="flex items-center gap-3 bg-[#141414] px-5 py-3">
              <Icone className="h-6 w-6 shrink-0 text-yellow-400" aria-hidden="true" />
              <div>
                <dt className="text-[11px] text-neutral-400">{rotulo}</dt>
                <dd className="text-lg font-black tabular-nums text-white">{valor}</dd>
              </div>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};

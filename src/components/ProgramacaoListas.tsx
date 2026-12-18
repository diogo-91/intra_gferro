import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ProgramacaoDoMes } from '../programacaoProducao';
import { situacaoNaLista, type AndamentoDoPedido, type SituacaoNaLista } from '../utils/andamentoPedidos';
import type { OrdemDeServico } from '../utils/ordensImpressas';
import { BOLINHAS, COLUNAS_DE_STATUS, LegendaDasBolinhas, Ponto } from './StatusSetores';

/** O semáforo de cada pedido, nas mesmas cores das linhas da Programação. */
const SEMAFORO: Record<SituacaoNaLista, { nome: string; fundo: string; ponto: string }> = {
  pronto: { nome: 'Pronto', fundo: 'bg-[#d5f0de]', ponto: 'bg-[#15803d]' },
  produzindo: { nome: 'Em produção', fundo: 'bg-[#fdeea6]', ponto: 'bg-[#eab308]' },
  parado: { nome: 'Não começou', fundo: 'bg-[#fbdada]', ponto: 'bg-[#d4162f]' },
  semOrdem: { nome: 'Sem ordem', fundo: 'bg-[#fbdada]', ponto: 'bg-[#d4162f]' },
  cancelado: { nome: 'Cancelado', fundo: 'bg-[#e6e5e1]', ponto: 'bg-[#66635d]' },
};
const SITUACOES = Object.keys(SEMAFORO) as SituacaoNaLista[];

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

interface Props {
  lista: { nome: string; numeros: number[] };
  dados: ProgramacaoDoMes | null;
  fabrica: { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean };
  ordens: OrdemDeServico[];
}

/** Os pedidos de uma lista de produção, na sequência enviada, com o status de cada um. */
export const ProgramacaoListas: React.FC<Props> = ({ lista, dados, fabrica, ordens }) => {
  const [cancelados, setCancelados] = useState<Set<number> | null>(null);
  const [falhouCancelados, setFalhouCancelados] = useState(false);
  const [filtro, setFiltro] = useState<SituacaoNaLista | null>(null);

  useEffect(() => {
    let parou = false;
    const ler = () => fetch('/api/dashboard/programacao/listas/cancelados', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((corpo) => { if (!parou) { setCancelados(new Set(corpo.cancelados)); setFalhouCancelados(false); } })
      .catch(() => { if (!parou) setFalhouCancelados(true); });
    void ler();
    const repete = setInterval(ler, 5 * 60_000);
    return () => { parou = true; clearInterval(repete); };
  }, []);

  useEffect(() => { setFiltro(null); }, [lista.nome]);

  /** Cliente, produto e dia programado de cada pedido, e quem já saiu da carteira. */
  const { pedidos, foraDaCarteira, cancelados: canceladosDaProgramacao } = useMemo(() => {
    const pedidos = new Map<number, { cliente: string; produto: string; dia: string }>();
    const foraDaCarteira = new Set<number>();
    const cancelados = new Set<number>();
    const produto = (p: { perfil: string; cor: string }) => [p.perfil, p.cor].filter(Boolean).join(' · ');
    for (const o of ordens) if (o.numero && o.cliente) pedidos.set(o.numero, { cliente: o.cliente, produto: o.produto, dia: '' });
    for (const p of dados?.disponiveis ?? []) pedidos.set(p.numero, { cliente: p.cliente, produto: produto(p), dia: p.onde?.inicio ?? '' });
    for (const s of dados?.semanas ?? []) {
      for (const c of s.cancelados ?? []) { cancelados.add(c.numero); pedidos.set(c.numero, { cliente: c.cliente, produto: produto(c), dia: c.dia }); }
      for (const d of s.dias) for (const p of d.pedidos) {
        pedidos.set(p.numero, { cliente: p.cliente, produto: produto(p), dia: d.dia });
        if (p.foraDaCarteira) foraDaCarteira.add(p.numero);
      }
    }
    return { pedidos, foraDaCarteira, cancelados };
  }, [dados, ordens]);

  const linhas = useMemo(() => {
    if (!fabrica.pedidos) return null;
    const todosCancelados = new Set([...(cancelados ?? []), ...canceladosDaProgramacao]);
    return lista.numeros.map((numero) => ({ numero, situacao: situacaoNaLista(numero, fabrica.pedidos!, todosCancelados, foraDaCarteira) }));
  }, [lista, fabrica.pedidos, cancelados, canceladosDaProgramacao, foraDaCarteira]);

  return (
    <div className="rounded-xl bg-white p-5 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">{lista.nome} · {lista.numeros.length} pedidos</h3>
          <p className="mt-1 text-sm text-[#66635d]">Na sequência enviada. O status acompanha o Apontamento e os cancelamentos do Nomus.</p>
        </div>
        <LegendaDasBolinhas />
      </div>

      {(fabrica.falhou && !fabrica.pedidos) && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#d4162f]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Sem contato com o Apontamento: não há como mostrar o status agora.</p>}
      {falhouCancelados && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#d4162f]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Não foi possível conferir os cancelados no Nomus: algum pode aparecer como ativo.</p>}

      {!linhas ? (
        !fabrica.falhou && <p className="mt-4 text-sm text-[#66635d]">Lendo o status no Apontamento...</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {SITUACOES.map((s) => (
              <button key={s} type="button" aria-pressed={filtro === s} onClick={() => setFiltro(filtro === s ? null : s)} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold ${SEMAFORO[s].fundo} ${filtro === s ? 'ring-2 ring-[#141414]' : ''}`}>
                <i className={`h-2 w-2 rounded-full ${SEMAFORO[s].ponto}`} aria-hidden="true" /> {SEMAFORO[s].nome} ({linhas.filter((l) => l.situacao === s).length})
              </button>
            ))}
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-[11px] uppercase text-[#66635d]">
                <tr>
                  {['Situação', 'Pedido', 'Cliente', 'Produto', 'Programado'].map((t) => <th key={t} className="px-2 py-2 font-bold">{t}</th>)}
                  {COLUNAS_DE_STATUS.map((c) => <th key={c.id} className="w-[56px] px-1 py-2 text-center font-bold">{c.nome}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeeeb]">
                {linhas.filter((l) => !filtro || l.situacao === filtro).map(({ numero, situacao }) => {
                  const p = pedidos.get(numero);
                  const porSetor = situacao === 'cancelado' ? undefined : fabrica.pedidos?.[numero]?.porSetor;
                  return (
                    <tr key={numero}>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${SEMAFORO[situacao].fundo}`}>
                          <i className={`h-2.5 w-2.5 rounded-full ${SEMAFORO[situacao].ponto}`} aria-hidden="true" /> {SEMAFORO[situacao].nome}
                        </span>
                      </td>
                      <td className={`whitespace-nowrap px-2 py-1.5 font-bold ${situacao === 'cancelado' ? 'line-through' : ''}`}>PD {String(numero).padStart(5, '0')}</td>
                      <td className="max-w-[220px] truncate px-2 py-1.5" title={p?.cliente}>{p?.cliente || '—'}</td>
                      <td className="max-w-[200px] truncate px-2 py-1.5" title={p?.produto}>{p?.produto || '—'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{p?.dia ? diaMes(p.dia) : '—'}</td>
                      {COLUNAS_DE_STATUS.map((c) => {
                        const bolinha = porSetor?.[c.id];
                        return (
                          <td key={c.id} className="px-1 py-1.5 text-center">
                            {bolinha ? <Ponto bolinha={bolinha} rotulo={`${c.nome}: ${BOLINHAS[bolinha].nome.toLowerCase()}`} /> : <span className="text-[#bdbbb4]">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { dataBr, rotuloCurto, semAcento, type ProgramacaoDoMes } from '../programacaoProducao';

// Dashboard > Programação: "onde está o pedido?". Procura nos meses que a tela alcança e leva até o dia dele.

/** O dia para onde a busca leva. */
export interface AlvoDaBusca { mes: string; inicio: string; dia: string; numero: number }

interface Lugar extends AlvoDaBusca { semana: string; gravada: boolean; parte: string }
interface Achado { numero: number; codigo: string; cliente: string; cidade: string; prazo: string | null; lugares: Lugar[] }

const MAXIMO = 8;

/** Tudo o que se sabe de cada pedido: os dias em que aparece e, se não tiver dia, o cadastro da carteira. */
function indice(programacoes: ProgramacaoDoMes[]) {
  const pedidos = new Map<number, Achado>();
  const achado = ({ numero, codigo, cliente, cidade, prazo }: Omit<Achado, 'lugares'>) => {
    let a = pedidos.get(numero);
    if (!a) pedidos.set(numero, (a = { numero, codigo, cliente, cidade, prazo, lugares: [] }));
    return a;
  };
  for (const p of programacoes) {
    for (const s of p.semanas) {
      for (const d of s.dias) {
        for (const x of d.pedidos) {
          achado(x).lugares.push({
            mes: p.mes, inicio: s.inicio, dia: d.dia, numero: x.numero,
            semana: s.nome.split(' (')[0], gravada: !!s.salva, parte: x.parte ? `parte ${x.parte.numero}/${x.parte.de}` : '',
          });
        }
      }
    }
  }
  for (const p of programacoes) for (const x of p.disponiveis) achado(x);
  for (const a of pedidos.values()) a.lugares.sort((x, y) => x.dia.localeCompare(y.dia));
  return [...pedidos.values()];
}

/** "2670", "02670" e "PD 2670" procuram pelo número; o resto, por pedido, cliente ou cidade. */
function procurar(pedidos: Achado[], texto: string) {
  const termo = semAcento(texto.trim());
  const numero = /^(pd)?\s*0*(\d+)$/.exec(termo)?.[2];
  const serve = (p: Achado) => (numero ? String(p.numero).includes(numero) : semAcento(`${p.codigo} ${p.cliente} ${p.cidade}`).includes(termo));
  const primeiroDia = (p: Achado) => p.lugares[0]?.dia ?? '9999';
  return pedidos.filter(serve).sort((a, b) =>
    Number(String(b.numero) === numero) - Number(String(a.numero) === numero) || primeiroDia(a).localeCompare(primeiroDia(b)) || a.numero - b.numero);
}

interface Props {
  dados: ProgramacaoDoMes;
  meses: { id: string; nome: string }[];
  aoEscolher: (alvo: AlvoDaBusca) => void;
}

export const ProgramacaoBusca: React.FC<Props> = ({ dados, meses, aoEscolher }) => {
  const [texto, setTexto] = useState('');
  const buscando = texto.trim().length >= 2;
  /** Os outros meses só são calculados quando alguém pesquisa; valem até a tela recalcular. */
  const [outros, setOutros] = useState<{ de: string; programacoes: ProgramacaoDoMes[]; falhou: boolean } | null>(null);
  const emDia = outros?.de === dados.geradoEm;

  useEffect(() => {
    if (!buscando || emDia) return;
    let cancelado = false;
    Promise.all(meses.filter((m) => m.id !== dados.mes).map((m) =>
      fetch(`/api/dashboard/programacao?mes=${m.id}`, { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((respostas: (ProgramacaoDoMes | null)[]) => {
        if (!cancelado) setOutros({ de: dados.geradoEm, programacoes: respostas.filter((r): r is ProgramacaoDoMes => !!r), falhou: respostas.some((r) => !r) });
      });
    return () => { cancelado = true; };
  }, [buscando, emDia, dados.geradoEm]);

  const achados = buscando ? procurar(indice([dados, ...(emDia ? outros!.programacoes : [])]), texto) : [];
  const escolher = (lugar: Lugar) => {
    setTexto('');
    aoEscolher({ mes: lugar.mes, inicio: lugar.inicio, dia: lugar.dia, numero: lugar.numero });
  };

  return (
    <div className="rounded-2xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)] print:hidden">
      <label className="flex items-center gap-2.5 px-4 py-2.5">
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setTexto('');
            if (e.key === 'Enter' && achados[0]?.lugares[0]) escolher(achados[0].lugares[0]);
          }}
          placeholder="Pesquisar pedido: número, cliente ou cidade"
          aria-label="Pesquisar pedido na programação"
          className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-[#9a978f]"
        />
        {buscando && !emDia && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#9a978f]" aria-label="Procurando nos outros meses" />}
        {texto && <button type="button" onClick={() => setTexto('')} aria-label="Limpar a pesquisa" className="rounded-lg p-1 text-[#66635d] hover:bg-[#f1f1ee]"><X className="h-4 w-4" aria-hidden="true" /></button>}
      </label>

      {buscando && (
        <div className="border-t border-[#efeeeb]" aria-live="polite">
          {achados.length === 0 && (
            <p className="px-4 py-3 text-xs text-[#66635d]">{emDia ? 'Nenhum pedido liberado encontrado. Confira o número ou se ele já está liberado no Nomus.' : 'Procurando…'}</p>
          )}
          <ul className="divide-y divide-[#efeeeb]">
            {achados.slice(0, MAXIMO).map((p) => (
              <li key={p.numero} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-xs">
                <b className="w-[68px] shrink-0 tabular-nums">{p.codigo}</b>
                <span className="min-w-[200px] flex-1">
                  <span className="block truncate font-semibold">{p.cliente}</span>
                  <span className="block truncate text-[#9a978f]">{[p.cidade, p.prazo && `prazo ${dataBr(p.prazo)}`].filter(Boolean).join(' · ')}</span>
                </span>
                {p.lugares.length === 0 && <span className="text-[#66635d]">{emDia ? `sem dia até ${meses[meses.length - 1].nome}` : 'procurando o dia…'}</span>}
                {p.lugares.map((l) => (
                  <button key={l.dia} type="button" onClick={() => escolher(l)} title="Abrir este dia" className="rounded-lg bg-[#141414] px-3 py-1.5 text-left font-bold text-white transition hover:bg-[#2b2b2b] active:scale-[0.97]">
                    <span className="text-yellow-400">{rotuloCurto(l.dia)}</span>
                    <span className="ml-2 text-[10px] font-medium text-neutral-400">{[l.semana, l.parte, l.gravada && 'gravada'].filter(Boolean).join(' · ')}</span>
                  </button>
                ))}
              </li>
            ))}
          </ul>
          {achados.length > MAXIMO && <p className="border-t border-[#efeeeb] px-4 py-2 text-[11px] text-[#9a978f]">Mais {achados.length - MAXIMO} pedidos. Digite mais para afinar.</p>}
          {emDia && outros!.falhou && <p className="border-t border-[#efeeeb] px-4 py-2 text-[11px] text-[#d4162f]">Não consegui consultar todos os meses.</p>}
        </div>
      )}
    </div>
  );
};

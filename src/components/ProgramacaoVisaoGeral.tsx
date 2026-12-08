import React, { useEffect, useState } from 'react';
import { ArrowRight, Box, Boxes, CalendarDays, ChevronDown, ChevronRight, Droplet, Eye, Layers, PaintBucket, Square, X, type LucideIcon } from 'lucide-react';
import { num, type MateriaisProgramacao, type ProgramacaoDoMes, type Quantidade, type SemanaProgramada } from '../programacaoProducao';

// Dashboard > Programação > Material: o que comprar no mês e em cada semana, numa tela só.

type Unidade = 't' | 'kg' | 'm' | 'tubos';

interface Grupo {
  /** Também é o começo das chaves do consumo de cada pedido. */
  id: 'bobina' | 'bobinaForro' | 'forroPvc' | 'eps' | 'pir' | 'cola' | 'tinta';
  nome: string;
  icone: LucideIcon;
  unidade: Unidade;
  total: (m: MateriaisProgramacao) => number;
  partes?: (m: MateriaisProgramacao) => Quantidade[];
}

const GRUPOS: Grupo[] = [
  { id: 'bobina', nome: 'Bobina das telhas', icone: Boxes, unidade: 't', total: (m) => m.bobinaKg, partes: (m) => m.bobinaPorPerfil },
  { id: 'bobinaForro', nome: 'Bobina do forro', icone: Layers, unidade: 't', total: (m) => m.bobinaForroKg ?? 0, partes: (m) => m.bobinaForroPorCor ?? [] },
  { id: 'forroPvc', nome: 'Forro PVC', icone: Box, unidade: 'm', total: (m) => m.forroPvcM ?? 0, partes: (m) => m.forroPvcPorCor ?? [] },
  { id: 'eps', nome: 'EPS', icone: Square, unidade: 'm', total: (m) => m.epsM },
  { id: 'pir', nome: 'PIR', icone: Square, unidade: 'm', total: (m) => m.pirM },
  { id: 'cola', nome: 'Cola', icone: Droplet, unidade: 'tubos', total: (m) => m.colaTubos },
  { id: 'tinta', nome: 'Tinta', icone: PaintBucket, unidade: 'kg', total: (m) => m.tintaKg, partes: (m) => m.tintaPorCor },
];

const CARTOES: Grupo['id'][] = ['bobina', 'bobinaForro', 'forroPvc', 'tinta'];

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const quantidade = (v: number, unidade: Unidade) => {
  if (!(v > 0)) return '–';
  if (unidade === 't') return v < 50 ? '< 0,1 t' : `${num(v / 1000, 1)} t`;
  return `${num(v)} ${unidade}`;
};

const periodoDaSemana = (s: SemanaProgramada) => `${s.dias[0].dia.slice(8)} a ${s.dias[s.dias.length - 1].dia.slice(8)}`;
const mesDaSemana = (s: SemanaProgramada) => MESES_CURTOS[Number(s.dias[0].dia.slice(5, 7)) - 1];
const situacao = (s: SemanaProgramada) => (s.emAndamento ? 'em andamento' : s.salva ? 'gravada' : 'prévia');

/** O que se quer detalhar: um material inteiro ou um perfil/cor dele. */
interface Escolha { grupo: Grupo; nome: string | null; total: number }

const Detalhes: React.FC<{ escolha: Escolha; semanas: SemanaProgramada[]; periodo: string; margem: number; aoFechar: () => void }> = ({ escolha, semanas, periodo, margem, aoFechar }) => {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  const { grupo, nome } = escolha;
  const unidade = grupo.unidade === 't' ? 'kg' : grupo.unidade;
  const casas = unidade === 'tubos' || unidade === 'kg' ? 1 : 0;
  const serve = (chave: string) => (nome === null ? chave === grupo.id || chave.startsWith(`${grupo.id}:`) : chave === `${grupo.id}:${nome}`);

  const porPedido = new Map<number, { codigo: string; cliente: string; semanas: string[]; qtd: number }>();
  for (const s of semanas) {
    for (const p of s.pedidos) {
      const qtd = Object.entries<number>(p.consumo ?? {}).reduce((t, [chave, v]) => (serve(chave) ? t + v : t), 0) * (1 + margem);
      if (!(qtd > 0)) continue;
      const linha = porPedido.get(p.numero) ?? { codigo: p.codigo, cliente: p.cliente, semanas: [], qtd: 0 };
      linha.qtd += qtd;
      linha.semanas.push(periodoDaSemana(s));
      porPedido.set(p.numero, linha);
    }
  }
  const linhas = [...porPedido.values()].sort((a, b) => b.qtd - a.qtd);
  const titulo = nome === null ? grupo.nome : `${grupo.nome} · ${nome}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f4a]/40 p-4" onClick={aoFechar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white text-[#0b1f4a] shadow-xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div>
            <h3 className="text-lg font-black">{titulo}: {quantidade(escolha.total, grupo.unidade)}</h3>
            <p className="text-xs text-[#566179]">{periodo} · {linhas.length} {linhas.length === 1 ? 'pedido' : 'pedidos'}, do que mais consome para o que menos consome</p>
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-lg p-1.5 hover:bg-[#eef2f9]"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-3 overflow-auto pb-2">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#f6f8fc] text-[11px] uppercase tracking-wide text-[#566179]">
              <tr><th className="px-5 py-2">Pedido</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Semana</th><th className="px-5 py-2 text-right">Quantidade</th></tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f6]">
              {linhas.map((l) => (
                <tr key={l.codigo}>
                  <td className="whitespace-nowrap px-5 py-1.5 font-bold">{l.codigo}</td>
                  <td className="max-w-[260px] truncate px-2 py-1.5" title={l.cliente}>{l.cliente}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-[#566179]">{l.semanas.join(', ')}</td>
                  <td className="whitespace-nowrap px-5 py-1.5 text-right tabular-nums">{num(l.qtd, casas)} {unidade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const ProgramacaoVisaoGeral: React.FC<{ dados: ProgramacaoDoMes; nomeDoMes: string; aoAbrirSemana: (indice: number) => void }> = ({ dados, nomeDoMes, aoAbrirSemana }) => {
  /** Índice da semana em destaque; null = o mês inteiro. */
  const [sel, setSel] = useState<number | null>(null);
  const [abertos, setAbertos] = useState<Grupo['id'][]>(['bobina', 'bobinaForro']);
  const [escolha, setEscolha] = useState<Escolha | null>(null);

  const semanas = dados.semanas.filter((s) => s.dias.length > 0);
  const semana = sel === null ? null : semanas[sel] ?? null;
  const doPeriodo = semana ? [semana] : semanas;
  const nomeDoPeriodo = semana ? `Semana de ${periodoDaSemana(semana)}/${mesDaSemana(semana)}` : nomeDoMes;
  const margem = dados.parametros.margemDeMaterial;
  // A lista de pedidos só existe depois que o serviço de pedidos passa a informar o consumo de cada um.
  const temDetalhes = semanas.some((s) => s.pedidos.some((p) => p.consumo));

  const somar = (lista: SemanaProgramada[], valor: (m: MateriaisProgramacao) => number) => lista.reduce((t, s) => t + valor(s.materiaisComMargem), 0);
  const daParte = (g: Grupo, nome: string) => (m: MateriaisProgramacao) => g.partes?.(m).find((x) => x.nome === nome)?.quantidade ?? 0;
  const nomesDasPartes = (g: Grupo): string[] => [...new Set<string>(semanas.flatMap((s) => g.partes?.(s.materiaisComMargem).map((x) => x.nome) ?? []))]
    .sort((a, b) => somar(semanas, daParte(g, b)) - somar(semanas, daParte(g, a)));

  if (!semanas.length) {
    return <p className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-sm text-[#566179] shadow-sm">Não há semanas a programar neste mês.</p>;
  }

  const destaque = (ativo: boolean) => (ativo ? 'bg-[#eaf3ff]' : '');
  const botaoDoPeriodo = (ativo: boolean) => `shrink-0 rounded-xl border px-3 py-1.5 text-sm font-bold ${ativo ? 'border-[#0b5fd6] bg-[#0b5fd6] text-white shadow' : 'border-[#e3e7ef] bg-white hover:border-[#0b5fd6]'}`;

  const linha = (g: Grupo, nome: string | null) => {
    const valor = nome === null ? g.total : daParte(g, nome);
    const total = somar(doPeriodo, valor);
    const aberto = abertos.includes(g.id);
    const Icone = g.icone;
    return (
      <tr key={`${g.id}:${nome ?? ''}`} className={nome === null ? 'font-bold' : 'text-[#3d4763]'}>
        <th scope="row" className={`px-3 text-left ${nome === null ? 'py-2 font-bold' : 'py-1 pl-[3.75rem] font-medium'}`}>
          {nome !== null ? nome : g.partes ? (
            <button type="button" aria-expanded={aberto} onClick={() => setAbertos((a) => (aberto ? a.filter((x) => x !== g.id) : [...a, g.id]))} className="flex items-center gap-2 font-bold">
              {aberto ? <ChevronDown className="h-4 w-4 text-[#566179]" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 text-[#566179]" aria-hidden="true" />}
              <Icone className="h-4 w-4 text-[#0b5fd6]" aria-hidden="true" /> {g.nome}
            </button>
          ) : (
            <span className="flex items-center gap-2 pl-6"><Icone className="h-4 w-4 text-[#0b5fd6]" aria-hidden="true" /> {g.nome}</span>
          )}
        </th>
        <td className={`px-3 text-right font-bold tabular-nums ${destaque(sel === null)}`}>{quantidade(somar(semanas, valor), g.unidade)}</td>
        {semanas.map((s, i) => <td key={s.inicio} className={`px-3 text-right tabular-nums ${destaque(sel === i)}`}>{quantidade(valor(s.materiaisComMargem), g.unidade)}</td>)}
        {temDetalhes && (
          <td className="px-3 text-right">
            {total > 0 && (
              <button type="button" onClick={() => setEscolha({ grupo: g, nome, total })} aria-label={`Ver pedidos: ${g.nome}${nome ? ` ${nome}` : ''}`} className="inline-flex items-center gap-1 rounded-lg border border-[#d7e3f7] bg-white px-2 py-0.5 text-[11px] font-bold text-[#0b5fd6] hover:bg-[#eaf3ff]">
                <Eye className="h-3 w-3" aria-hidden="true" /> Detalhes
              </button>
            )}
          </td>
        )}
      </tr>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">Visão geral do mês</h2>
          <p className="text-sm text-[#566179]">{nomeDoPeriodo} · com {num(margem * 100)}% de segurança, sem descontar o estoque</p>
        </div>
        <div className="flex max-w-full gap-2 overflow-x-auto" role="group" aria-label="Período">
          <button type="button" aria-pressed={sel === null} onClick={() => setSel(null)} className={botaoDoPeriodo(sel === null)}>
            <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden="true" /> Mês</span>
          </button>
          {semanas.map((s, i) => (
            <button key={s.inicio} type="button" aria-pressed={sel === i} onClick={() => setSel(i)} className={botaoDoPeriodo(sel === i)}>
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span className="text-left leading-tight">{periodoDaSemana(s)}<span className={`block text-[11px] font-medium ${sel === i ? 'text-blue-100' : 'text-[#566179]'}`}>({mesDaSemana(s)})</span></span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CARTOES.map((id) => {
          const g = GRUPOS.find((x) => x.id === id)!;
          const Icone = g.icone;
          return (
            <div key={id} className="flex items-center gap-3 rounded-2xl border border-[#edf0f6] bg-white p-4 shadow-sm">
              <span className="rounded-xl bg-[#eaf3ff] p-2.5"><Icone className="h-6 w-6 text-[#0b5fd6]" aria-hidden="true" /></span>
              <span>
                <strong className="block text-2xl font-black tabular-nums leading-tight">{quantidade(somar(doPeriodo, g.total), g.unidade)}</strong>
                <small className="block text-xs font-semibold text-[#566179]">{g.nome}</small>
              </span>
            </div>
          );
        })}
      </section>

      <div className="overflow-x-auto rounded-2xl border border-[#edf0f6] bg-white shadow-sm">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-[#f6f8fc] text-xs text-[#566179]">
            <tr>
              <th className="px-3 py-2 text-left">Material</th>
              <th className={`px-3 py-2 text-right ${destaque(sel === null)}`}>Mês<span className="block font-medium">total</span></th>
              {semanas.map((s, i) => (
                <th key={s.inicio} className={`px-3 py-2 text-right ${destaque(sel === i)}`}>
                  {periodoDaSemana(s)}<span className="block font-medium">({mesDaSemana(s)}) · {situacao(s)}</span>
                </th>
              ))}
              {temDetalhes && <th className="px-3 py-2"><span className="sr-only">Pedidos</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf0f6]">
            {GRUPOS.map((g) => (
              <React.Fragment key={g.id}>
                {linha(g, null)}
                {abertos.includes(g.id) && g.partes && nomesDasPartes(g).map((nome) => linha(g, nome))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#566179]">
        <p>
          Semana <b>prévia</b> ainda pode mudar até ser gravada.
          {dados.semanasOcultas.length > 0 && ` Semanas encerradas não entram no total (${dados.semanasOcultas.join(', ')}).`}
        </p>
        {semana && (
          <button type="button" onClick={() => aoAbrirSemana(dados.semanas.indexOf(semana))} className="inline-flex items-center gap-1 font-bold text-[#0b5fd6]">
            Abrir a programação desta semana <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {escolha && <Detalhes escolha={escolha} semanas={doPeriodo} periodo={nomeDoPeriodo} margem={margem} aoFechar={() => setEscolha(null)} />}
    </div>
  );
};

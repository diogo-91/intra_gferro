import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Eye, X } from 'lucide-react';
import { num, semAcento, type MateriaisProgramacao, type ProgramacaoDoMes, type Quantidade, type SemanaProgramada } from '../programacaoProducao';
import { Ilustracao } from './EstoqueDashboard';

// Dashboard > Programação > Material: um cartão por material, com o que o período escolhido (mês ou semana) precisa.

type Unidade = 't' | 'kg' | 'm' | 'tubos';

interface Grupo {
  /** Também é o começo das chaves do consumo de cada pedido. */
  id: 'bobina' | 'bobinaForro' | 'forroPvc' | 'eps' | 'pir' | 'cola' | 'tinta';
  nome: string;
  /** Desenho emprestado da tela de Estoque. */
  desenho: string;
  /** Cor do cartão: a forte (texto, barras) e a clara (fundo). */
  cor: string;
  fundo: string;
  unidade: Unidade;
  total: (m: MateriaisProgramacao) => number;
  /** Perfis ou cores do material, e como chamá-los. */
  partes?: (m: MateriaisProgramacao) => Quantidade[];
  chamadas?: [string, string];
}

const GRUPOS: Grupo[] = [
  { id: 'bobina', nome: 'Bobina das telhas', desenho: 'Bobinas', cor: '#0b5fd6', fundo: '#e4efff', unidade: 't', total: (m) => m.bobinaKg, partes: (m) => m.bobinaPorPerfil, chamadas: ['perfil', 'perfis'] },
  { id: 'bobinaForro', nome: 'Bobina do forro', desenho: 'Bobinas', cor: '#a8560a', fundo: '#fdeedb', unidade: 't', total: (m) => m.bobinaForroKg ?? 0, partes: (m) => m.bobinaForroPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'tinta', nome: 'Tinta', desenho: 'Tintas', cor: '#6d28d9', fundo: '#efe8ff', unidade: 'kg', total: (m) => m.tintaKg, partes: (m) => m.tintaPorCor, chamadas: ['cor', 'cores'] },
  { id: 'forroPvc', nome: 'Forro PVC', desenho: 'Placas de EPS', cor: '#0f766e', fundo: '#dcf3ef', unidade: 'm', total: (m) => m.forroPvcM ?? 0, partes: (m) => m.forroPvcPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'eps', nome: 'EPS', desenho: 'Blocos de EPS', cor: '#0369a1', fundo: '#dff1fc', unidade: 'm', total: (m) => m.epsM },
  { id: 'pir', nome: 'PIR', desenho: 'Placas de PIR', cor: '#8a6100', fundo: '#fdf3cc', unidade: 'm', total: (m) => m.pirM },
  { id: 'cola', nome: 'Cola', desenho: 'Cola', cor: '#b4145a', fundo: '#fde4ef', unidade: 'tubos', total: (m) => m.colaTubos },
];

/** Cor de verdade de cada tinta, forro e PVC, para reconhecer no olho. A primeira que o nome começar vale. */
const AMOSTRAS: [string, string][] = [
  ['amadeirado escuro', '#6b3f1d'], ['amadeirado claro', '#c8925a'], ['amadeirado', '#a0662f'], ['cumaru', '#8a4b25'], ['imbuia', '#4e3220'],
  ['branco', '#ffffff'], ['preto', '#1f2430'], ['natural', '#c3cad4'], ['bege', '#d9c3a0'], ['ceramica', '#b4532a'], ['aco corten', '#96451c'],
  ['marrom sepia', '#4f3526'], ['marrom castanho', '#6b3a2a'], ['marrom', '#7c4a2d'],
  ['cinza grafite', '#454d59'], ['cinza claro', '#c9d1dc'], ['cinza', '#8b95a5'],
  ['verde escuro', '#14532d'], ['verde claro', '#5fd68a'], ['verde', '#169a47'],
  ['azul del rey', '#1b3fb5'], ['azul', '#2f7be8'], ['vermelho', '#d92d2d'], ['amarelo', '#f5c518'], ['laranja', '#f2761b'],
];
const amostra = (nome: string) => AMOSTRAS.find(([comeco]) => semAcento(nome).startsWith(comeco))?.[1];

/** Quantas cores o cartão mostra antes do "ver todas". */
const PARTES_A_VISTA = 5;

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const quantidade = (v: number, unidade: Unidade) => {
  if (!(v > 0)) return '–';
  if (unidade === 't') return v < 50 ? '< 0,1 t' : `${num(v / 1000, 1)} t`;
  return `${num(v)} ${unidade}`;
};

/** A tinta é comprada em caixa fechada (o mesmo valor do almoxarifado no app de Apontamento). */
const KG_POR_CAIXA_DE_TINTA = 25;
const caixasDeTinta = (kg: number) => Math.ceil(kg / KG_POR_CAIXA_DE_TINTA - 1e-9);
const textoDeCaixas = (n: number) => `${num(n)} ${n === 1 ? 'caixa' : 'caixas'}`;

const periodoDaSemana = (s: SemanaProgramada) => `${s.dias[0].dia.slice(8)} a ${s.dias[s.dias.length - 1].dia.slice(8)}`;
const mesDaSemana = (s: SemanaProgramada) => MESES_CURTOS[Number(s.dias[0].dia.slice(5, 7)) - 1];
const situacao = (s: SemanaProgramada) => (s.emAndamento ? 'em andamento' : s.salva ? 'gravada' : 'prévia');

/** Chave do consumo de um pedido que entra no material (inteiro, ou só um perfil/cor). */
const entra = (chave: string, grupo: Grupo['id'], nome: string | null) => (nome === null ? chave === grupo || chave.startsWith(`${grupo}:`) : chave === `${grupo}:${nome}`);

/** O que se quer detalhar: um material inteiro ou um perfil/cor dele. */
interface Escolha { grupo: Grupo; nome: string | null; total: number; caixas?: number }

const Detalhes: React.FC<{ escolha: Escolha; semanas: SemanaProgramada[]; periodo: string; margem: number; aoFechar: () => void }> = ({ escolha, semanas, periodo, margem, aoFechar }) => {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  const { grupo, nome } = escolha;
  const unidade = grupo.unidade === 't' ? 'kg' : grupo.unidade;
  const casas = unidade === 'tubos' || unidade === 'kg' ? 1 : 0;
  const porPedido = new Map<number, { codigo: string; cliente: string; semanas: string[]; qtd: number }>();
  for (const s of semanas) {
    for (const p of s.pedidos) {
      const qtd = Object.entries<number>(p.consumo ?? {}).reduce((t, [chave, v]) => (entra(chave, grupo.id, nome) ? t + v : t), 0) * (1 + margem);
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
            <h3 className="text-lg font-black">{titulo}: {quantidade(escolha.total, grupo.unidade)}{escolha.caixas ? ` / ${textoDeCaixas(escolha.caixas)}` : ''}</h3>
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

const Cartao: React.FC<{
  grupo: Grupo;
  total: number;
  partes: Quantidade[];
  /** Quantos pedidos usam o material; null = o serviço de pedidos ainda não informa. */
  pedidos: number | null;
  /** Parte do total do mês que a semana escolhida representa; null = mês inteiro. */
  doMes: number | null;
  aoDetalhar: (nome: string | null, total: number, caixas?: number) => void;
}> = ({ grupo, total, partes, pedidos, doMes, aoDetalhar }) => {
  const [todas, setTodas] = useState(false);
  const semUso = !(total > 0);
  const semCor = grupo.id === 'tinta' ? partes.find((x) => x.nome === 'Cor a definir') : undefined;
  const aVista = todas ? partes : partes.slice(0, PARTES_A_VISTA);
  const [singular, plural] = grupo.chamadas ?? ['', ''];
  const emCaixas = grupo.id === 'tinta';
  // Cada cor é comprada separada: o total de caixas é a soma das caixas de cada uma.
  const caixas = emCaixas ? partes.reduce((t, x) => t + caixasDeTinta(x.quantidade), 0) : undefined;
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[#e3e7ef] bg-white text-[#0b1f4a] shadow-sm" style={{ borderTop: `5px solid ${grupo.cor}` }}>
      <div className="flex items-start justify-between gap-2 px-4 py-3" style={{ background: grupo.fundo }}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-12 w-14 shrink-0 rounded-xl bg-white p-1 shadow-sm"><Ilustracao categoria={grupo.desenho} /></span>
          <h3 className="text-base font-black leading-tight" style={{ color: grupo.cor }}>
            {grupo.nome}
            <span className="block text-[11px] font-semibold text-[#3d4763]">{grupo.partes ? `${partes.length} ${partes.length === 1 ? singular : plural}` : grupo.unidade === 'tubos' ? 'em tubos' : 'em metros'}</span>
          </h3>
        </div>
        {semUso && <span className="shrink-0 rounded-lg bg-neutral-400 px-2.5 py-0.5 text-xs font-bold text-white">Não usa</span>}
        {semCor && <span className="shrink-0 rounded-lg bg-[#e8243c] px-2.5 py-0.5 text-xs font-bold text-white">Atenção</span>}
      </div>

      <div className="flex flex-1 flex-col px-4 pb-4">
      <div className="mt-4 flex">
        <div className="min-w-0 flex-1"><small className="block text-xs text-[#566179]">Precisa</small><strong className="block text-2xl font-black tabular-nums leading-tight" style={{ color: grupo.cor }}>{quantidade(total, grupo.unidade)}</strong>{!!caixas && <span className="block text-sm font-bold text-[#3d4763]">{textoDeCaixas(caixas)}</span>}</div>
        <div className="min-w-0 flex-1 border-l border-[#e3e7ef] pl-3"><small className="block text-xs text-[#566179]">Pedidos</small><strong className="block text-2xl font-black tabular-nums leading-tight">{pedidos === null ? '–' : num(pedidos)}</strong></div>
      </div>

      {grupo.partes && partes.length > 0 && (
        <ul className="mt-4 space-y-2">
          {aVista.map((x, i) => {
            // Cor de verdade; sem ela (perfil), tons da cor do cartão; "a definir", vermelho.
            const tinta = x === semCor ? '#e8243c' : amostra(x.nome) ?? (i % 2 ? `${grupo.cor}99` : grupo.cor);
            const conteudo = (
              <>
                <span className="flex items-center gap-1.5 text-xs">
                  <i className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: tinta }} aria-hidden="true" />
                  <span className="truncate">{x.nome}</span><b className="ml-auto shrink-0 tabular-nums">{quantidade(x.quantidade, grupo.unidade)}{emCaixas && ` / ${textoDeCaixas(caixasDeTinta(x.quantidade))}`}</b>
                </span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[#e6e9f0]"><i className="block h-full rounded-full ring-1 ring-inset ring-black/20" style={{ width: `${Math.min(100, (x.quantidade / total) * 100)}%`, background: tinta }} /></span>
              </>
            );
            return (
              <li key={x.nome}>
                {pedidos === null ? conteudo : (
                  <button type="button" onClick={() => aoDetalhar(x.nome, x.quantidade, emCaixas ? caixasDeTinta(x.quantidade) : undefined)} aria-label={`Ver pedidos: ${grupo.nome} ${x.nome}`} className="block w-full rounded text-left hover:bg-[#f6f8fc]">{conteudo}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {partes.length > PARTES_A_VISTA && (
        <button type="button" aria-expanded={todas} onClick={() => setTodas((v) => !v)} className="mt-2 self-start text-xs font-bold" style={{ color: grupo.cor }}>
          {todas ? 'Ver menos' : `Ver mais ${partes.length - PARTES_A_VISTA} ${partes.length - PARTES_A_VISTA === 1 ? singular : plural}`}
        </button>
      )}

      <div className="mt-auto">
        {doMes !== null && !semUso && (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#e6e9f0]"><i className="block h-full rounded-full" style={{ width: `${Math.min(100, doMes * 100)}%`, background: grupo.cor }} /></div>
            <span className="mt-1.5 block text-[11px] text-[#566179]">{num(doMes * 100)}% do total do mês</span>
          </>
        )}
        {emCaixas && !semUso && <p className="mt-2 text-[11px] text-[#566179]">Caixa de {KG_POR_CAIXA_DE_TINTA} kg, arredondando para cima em cada cor.</p>}
        {semCor && <p className="mt-2 text-[11px] font-semibold text-[#d4162f]">{quantidade(semCor.quantidade, grupo.unidade)} ({textoDeCaixas(caixasDeTinta(semCor.quantidade))}) sem cor: definir antes de comprar</p>}
        {pedidos !== null && !semUso && (
          <button type="button" onClick={() => aoDetalhar(null, total, caixas)} aria-label={`Ver pedidos: ${grupo.nome}`} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white hover:brightness-110" style={{ background: grupo.cor }}>
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Ver pedidos
          </button>
        )}
      </div>
      </div>
    </article>
  );
};

export const ProgramacaoVisaoGeral: React.FC<{ dados: ProgramacaoDoMes; nomeDoMes: string; aoAbrirSemana: (indice: number) => void }> = ({ dados, nomeDoMes, aoAbrirSemana }) => {
  /** Índice da semana escolhida; null = o mês inteiro. */
  const [sel, setSel] = useState<number | null>(null);
  const [escolha, setEscolha] = useState<Escolha | null>(null);

  const semanas = dados.semanas.filter((s) => s.dias.length > 0);
  const semana = sel === null ? null : semanas[sel] ?? null;
  const doPeriodo = semana ? [semana] : semanas;
  const nomeDoPeriodo = semana ? `Semana de ${periodoDaSemana(semana)}/${mesDaSemana(semana)}` : `${nomeDoMes} inteiro`;
  const margem = dados.parametros.margemDeMaterial;
  // A contagem e a lista de pedidos só existem depois que o serviço de pedidos passa a informar o consumo de cada um.
  const temDetalhes = semanas.some((s) => s.pedidos.some((p) => p.consumo));

  if (!semanas.length) {
    return <p className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-sm text-[#566179] shadow-sm">Não há semanas a programar neste mês.</p>;
  }

  const somar = (lista: SemanaProgramada[], g: Grupo) => lista.reduce((t, s) => t + g.total(s.materiaisComMargem), 0);
  const partesDoPeriodo = (g: Grupo) => {
    const soma = new Map<string, number>();
    for (const s of doPeriodo) for (const x of g.partes?.(s.materiaisComMargem) ?? []) soma.set(x.nome, (soma.get(x.nome) ?? 0) + x.quantidade);
    return [...soma].map(([nome, qtd]) => ({ nome, quantidade: qtd })).sort((a, b) => b.quantidade - a.quantidade);
  };
  const pedidosDoPeriodo = (g: Grupo) => new Set(doPeriodo.flatMap((s) => s.pedidos).filter((p) => Object.keys(p.consumo ?? {}).some((c) => entra(c, g.id, null))).map((p) => p.numero)).size;

  const botaoDoPeriodo = (ativo: boolean) => `shrink-0 rounded-xl border px-3 py-1.5 text-sm font-bold ${ativo ? 'border-[#0b5fd6] bg-[#0b5fd6] text-white shadow' : 'border-[#bcd3f7] bg-[#e4efff] text-[#0b3d91] hover:border-[#0b5fd6]'}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">{nomeDoPeriodo}{semana && <span className="ml-2 text-sm font-semibold text-[#566179]">{situacao(semana)}</span>}</h2>
          <p className="text-sm text-[#566179]">Material necessário, com {num(margem * 100)}% de segurança e sem descontar o estoque</p>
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

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {GRUPOS.map((g) => {
          const total = somar(doPeriodo, g);
          const mes = somar(semanas, g);
          return (
            <Cartao
              key={`${g.id}-${sel ?? 'mes'}`}
              grupo={g}
              total={total}
              partes={partesDoPeriodo(g)}
              pedidos={temDetalhes ? pedidosDoPeriodo(g) : null}
              doMes={semana && mes > 0 ? total / mes : null}
              aoDetalhar={(nome, qtd, caixas) => setEscolha({ grupo: g, nome, total: qtd, caixas })}
            />
          );
        })}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#566179]">
        <p>
          {doPeriodo.some((s) => !s.salva) && 'Semana ainda não gravada pode mudar.'}
          {!semana && dados.semanasOcultas.length > 0 && ` Semanas encerradas não entram no total (${dados.semanasOcultas.join(', ')}).`}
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

import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, CircleDot, Cylinder, Disc3, Droplets, Layers, PaintRoller, PanelTop, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { num, semAcento, type MateriaisProgramacao, type ProgramacaoDoMes, type Quantidade, type SemanaProgramada } from '../programacaoProducao';

// Dashboard > Programação > Material: uma ficha por material, com o que o período escolhido (mês ou semana) precisa.
// Visual: preto e amarelo da GFERRO; as outras cores são as de verdade de cada tinta e forro.

type Unidade = 't' | 'kg' | 'm' | 'tubos';

interface Grupo {
  /** Também é o começo das chaves do consumo de cada pedido. */
  id: 'bobina' | 'bobinaForro' | 'forroPvc' | 'eps' | 'pir' | 'cola' | 'tinta';
  nome: string;
  unidade: Unidade;
  Icone: LucideIcon;
  /** Selo do ícone: preto com amarelo ou amarelo com preto. */
  tom: 'escuro' | 'amarelo';
  total: (m: MateriaisProgramacao) => number;
  /** Perfis ou cores do material, e como chamá-los. */
  partes?: (m: MateriaisProgramacao) => Quantidade[];
  chamadas?: [string, string];
}

const GRUPOS: Grupo[] = [
  { id: 'bobina', Icone: Disc3, tom: 'escuro', nome: 'Bobina das telhas', unidade: 't', total: (m) => m.bobinaKg, partes: (m) => m.bobinaPorPerfil, chamadas: ['perfil', 'perfis'] },
  { id: 'bobinaForro', Icone: CircleDot, tom: 'amarelo', nome: 'Bobina do forro', unidade: 't', total: (m) => m.bobinaForroKg ?? 0, partes: (m) => m.bobinaForroPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'tinta', Icone: PaintRoller, tom: 'escuro', nome: 'Tinta', unidade: 'kg', total: (m) => m.tintaKg, partes: (m) => m.tintaPorCor, chamadas: ['cor', 'cores'] },
  { id: 'forroPvc', Icone: PanelTop, tom: 'amarelo', nome: 'Forro PVC', unidade: 'm', total: (m) => m.forroPvcM ?? 0, partes: (m) => m.forroPvcPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'eps', Icone: Layers, tom: 'amarelo', nome: 'EPS', unidade: 'm', total: (m) => m.epsM },
  { id: 'pir', Icone: Cylinder, tom: 'escuro', nome: 'PIR', unidade: 'm', total: (m) => m.pirM },
  { id: 'cola', Icone: Droplets, tom: 'amarelo', nome: 'Cola', unidade: 'tubos', total: (m) => m.colaTubos },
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
/** Perfil de bobina não tem cor própria: preto, amarelo e cinza para separar na barra. */
const CORES_DE_PERFIL = ['#141414', '#facc15', '#9a978f', '#d6d4ce'];
const corDaParte = (grupo: Grupo['id'], nome: string, indice: number) => (grupo === 'bobina' ? CORES_DE_PERFIL[indice % CORES_DE_PERFIL.length] : amostra(nome) ?? '#d6d4ce');

const SUPERFICIE = 'rounded-2xl bg-white ring-1 ring-black/[0.06] shadow-[0_10px_30px_-20px_rgba(20,20,20,0.4)]';
const SELO: Record<Grupo['tom'], string> = { escuro: 'bg-[#141414] text-yellow-400', amarelo: 'bg-yellow-400 text-[#141414]' };

/** Enfeite no canto dos cartões de um número só. */
const Onda: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" className={`pointer-events-none absolute bottom-0 right-0 h-3/4 w-3/4 ${className}`}>
    <path d="M0 100 C 90 95 130 45 210 56 S 330 60 400 8 V 100 Z" fill="currentColor" opacity="0.5" />
    <path d="M60 100 C 150 100 190 64 260 76 S 350 70 400 42 V 100 Z" fill="currentColor" />
  </svg>
);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" onClick={aoFechar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#141414] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#efeeeb] px-5 py-4">
          <div>
            <h3 className="text-lg font-bold tracking-tight">{titulo}: {quantidade(escolha.total, grupo.unidade)}{escolha.caixas ? ` / ${textoDeCaixas(escolha.caixas)}` : ''}</h3>
            <p className="text-xs text-[#66635d]">{periodo} · {linhas.length} {linhas.length === 1 ? 'pedido' : 'pedidos'}, do que mais consome para o que menos consome</p>
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-lg p-1.5 text-[#66635d] transition hover:bg-[#f1f1ee] hover:text-[#141414]"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-auto pb-2">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-[#e6e5e1] bg-white text-[11px] text-[#9a978f]">
              <tr><th className="px-5 py-2">Pedido</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Semana</th><th className="px-5 py-2 text-right">Quantidade</th></tr>
            </thead>
            <tbody className="divide-y divide-[#efeeeb]">
              {linhas.map((l) => (
                <tr key={l.codigo} className="hover:bg-[#f9f9f8]">
                  <td className="whitespace-nowrap px-5 py-2 font-bold">{l.codigo}</td>
                  <td className="max-w-[260px] truncate px-2 py-2" title={l.cliente}>{l.cliente}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-[#66635d]">{l.semanas.join(', ')}</td>
                  <td className="whitespace-nowrap px-5 py-2 text-right tabular-nums">{num(l.qtd, casas)} {unidade}</td>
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
  const medida = grupo.partes ? `${partes.length} ${partes.length === 1 ? singular : plural}` : '';
  const { Icone } = grupo;
  const textoDosPedidos = pedidos === null ? '' : `${num(pedidos)} ${pedidos === 1 ? 'pedido' : 'pedidos'}`;

  // Material de um número só (EPS, PIR e cola): cartão deitado.
  if (!grupo.partes) {
    return (
      <article className={`@container relative flex items-center gap-3 overflow-hidden ${SUPERFICIE} px-4 py-3 text-[#141414] xl:col-span-4`}>
        <Onda className={grupo.tom === 'amarelo' ? 'text-yellow-100' : 'text-[#ecebe7]'} />
        <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${SELO[grupo.tom]}`}><Icone className="h-5 w-5" aria-hidden="true" /></span>
        <div className="relative min-w-0">
          <h3 className="text-xs font-bold">{grupo.nome}</h3>
          {semUso ? (
            <p className="mt-1 text-xs text-[#9a978f]">Não usa neste período.</p>
          ) : (
            <strong className="block whitespace-nowrap text-[22px] font-bold tabular-nums leading-tight tracking-[-0.025em]">{quantidade(total, grupo.unidade)}</strong>
          )}
          {doMes !== null && !semUso && <p className="text-xs text-[#9a978f]">{num(doMes * 100)}% do total do mês</p>}
          {!semUso && textoDosPedidos && <p className="text-xs text-[#66635d] @min-[380px]:hidden">{textoDosPedidos}</p>}
        </div>
        {!semUso && textoDosPedidos && (
          <>
            <span className="relative ml-auto hidden whitespace-nowrap border-l border-[#e6e5e1] py-1.5 pl-4 text-xs text-[#66635d] @min-[380px]:block">{textoDosPedidos}</span>
            <button type="button" onClick={() => aoDetalhar(null, total)} aria-label={`Ver pedidos: ${grupo.nome}`} title="Ver pedidos" className={`relative ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-md transition hover:scale-105 active:scale-95 @min-[380px]:ml-0 ${SELO[grupo.tom]}`}>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}
      </article>
    );
  }

  return (
    <article className={`@container flex flex-col ${SUPERFICIE} p-4 text-[#141414] xl:col-span-3`}>
      <header className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${SELO[grupo.tom]}`}><Icone className="h-4 w-4" aria-hidden="true" /></span>
        <h3 className="min-w-0 flex-1 text-[13px] font-bold leading-tight">{grupo.nome}</h3>
        {!semUso && medida && <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f1f1ee] px-2 py-0.5 text-[10px] font-semibold">{medida}</span>}
      </header>

      {semUso ? (
        <p className="mt-2 text-xs text-[#9a978f]">Não usa neste período.</p>
      ) : (
        <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="text-[26px] font-bold tabular-nums leading-none tracking-[-0.025em]">{quantidade(total, grupo.unidade)}</strong>
          {!!caixas && <span className="rounded-full bg-yellow-400 px-2.5 py-0.5 text-[11px] font-bold tabular-nums">{textoDeCaixas(caixas)}</span>}
        </p>
      )}
      {doMes !== null && !semUso && <p className="mt-1 text-[11px] text-[#9a978f]">{num(doMes * 100)}% do total do mês</p>}

      {grupo.partes && partes.length > 0 && (
        <>
          {/* Quanto cada cor ou perfil pesa no total. */}
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {partes.map((x, i) => (
              <i key={x.nome} title={x.nome} className="min-w-[3px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.18)]" style={{ flex: `${x.quantidade} 1 0%`, background: corDaParte(grupo.id, x.nome, i) }} />
            ))}
          </div>
          <ul className="-mx-2 mt-2">
            {aVista.map((x, i) => {
              const conteudo = (
                <span className={`flex items-center gap-2 px-2 py-1 text-xs ${x === semCor ? 'font-semibold text-[#d4162f]' : ''}`}>
                  <i className="h-2.5 w-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)]" style={{ background: corDaParte(grupo.id, x.nome, i) }} aria-hidden="true" />
                  <span className="truncate">{x.nome}</span>
                  <span className="ml-auto flex shrink-0 flex-col items-end @min-[210px]:flex-row @min-[210px]:items-baseline @min-[210px]:gap-2">
                    <b className="font-semibold tabular-nums">{quantidade(x.quantidade, grupo.unidade)}</b>
                    {emCaixas && <span className="text-[11px] tabular-nums text-[#9a978f] @min-[210px]:w-[56px] @min-[210px]:text-right">{textoDeCaixas(caixasDeTinta(x.quantidade))}</span>}
                  </span>
                </span>
              );
              return (
                <li key={x.nome}>
                  {pedidos === null ? conteudo : (
                    <button type="button" onClick={() => aoDetalhar(x.nome, x.quantidade, emCaixas ? caixasDeTinta(x.quantidade) : undefined)} aria-label={`Ver pedidos: ${grupo.nome} ${x.nome}`} className="block w-full rounded-lg text-left transition-colors hover:bg-[#f7f7f5]">{conteudo}</button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {partes.length > PARTES_A_VISTA && (
        <button type="button" aria-expanded={todas} onClick={() => setTodas((v) => !v)} className="mt-1 self-start text-xs font-semibold text-[#66635d] hover:text-[#141414]">
          {todas ? 'Ver menos' : `Ver mais ${partes.length - PARTES_A_VISTA} ${partes.length - PARTES_A_VISTA === 1 ? singular : plural}`}
        </button>
      )}
      {semCor && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-[#fdf0f1] px-2.5 py-2 text-[11px] font-semibold text-[#b3122a]">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{quantidade(semCor.quantidade, grupo.unidade)} ({textoDeCaixas(caixasDeTinta(semCor.quantidade))}) sem cor: definir antes de comprar</span>
        </p>
      )}
      {emCaixas && !semUso && <p className="mt-2 text-[11px] text-[#9a978f]">Caixa de {KG_POR_CAIXA_DE_TINTA} kg, arredondando para cima em cada cor.</p>}

      {!semUso && pedidos !== null && (
        <footer className="mt-auto pt-3">
          <button type="button" onClick={() => aoDetalhar(null, total, caixas)} aria-label={`Ver pedidos: ${grupo.nome}`} className="group flex w-full items-center justify-between gap-2 border-t border-[#efeeeb] pt-3 text-xs">
            <span className="text-[#9a978f]">{num(pedidos)} {pedidos === 1 ? 'pedido' : 'pedidos'}</span>
            <span className="inline-flex items-center gap-1 font-bold">Ver pedidos <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
          </button>
        </footer>
      )}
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
    return <p className="rounded-xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)] p-5 text-sm text-[#66635d]">Não há semanas a programar neste mês.</p>;
  }

  const somar = (lista: SemanaProgramada[], g: Grupo) => lista.reduce((t, s) => t + g.total(s.materiaisComMargem), 0);
  const partesDoPeriodo = (g: Grupo) => {
    const soma = new Map<string, number>();
    for (const s of doPeriodo) for (const x of g.partes?.(s.materiaisComMargem) ?? []) soma.set(x.nome, (soma.get(x.nome) ?? 0) + x.quantidade);
    return [...soma].map(([nome, qtd]) => ({ nome, quantidade: qtd })).sort((a, b) => b.quantidade - a.quantidade);
  };
  const pedidosDoPeriodo = (g: Grupo) => new Set(doPeriodo.flatMap((s) => s.pedidos).filter((p) => Object.keys(p.consumo ?? {}).some((c) => entra(c, g.id, null))).map((p) => p.numero)).size;

  const botaoDoPeriodo = (ativo: boolean) => `shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold tabular-nums transition active:scale-[0.97] ${ativo ? 'bg-yellow-400 text-[#141414] shadow-md' : 'bg-[#f1f1ee] text-[#33322f] hover:bg-[#e6e5e1]'}`;

  return (
    <div className="space-y-3">
      <div className={`flex flex-wrap items-center justify-between gap-3 ${SUPERFICIE} px-4 py-2.5`}>
        <div className="flex items-center gap-3">
          <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold leading-tight tracking-tight">{nomeDoPeriodo}{semana && <span className="ml-2 text-xs font-semibold text-[#66635d]">{situacao(semana)}</span>}</h2>
            <p className="text-[11px] text-[#66635d]">Material necessário, com {num(margem * 100)}% de segurança e sem descontar o estoque</p>
          </div>
        </div>
        <div className="flex max-w-full gap-2 overflow-x-auto py-0.5" role="group" aria-label="Período">
          <button type="button" aria-pressed={sel === null} onClick={() => setSel(null)} className={botaoDoPeriodo(sel === null)}>Mês</button>
          {semanas.map((s, i) => (
            <button key={s.inicio} type="button" aria-pressed={sel === i} onClick={() => setSel(i)} className={botaoDoPeriodo(sel === i)}>{periodoDaSemana(s)}</button>
          ))}
        </div>
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#66635d]">
        <p>
          {doPeriodo.some((s) => !s.salva) && 'Semana ainda não gravada pode receber pedido novo.'}
          {!semana && dados.semanasOcultas.length > 0 && ` Semanas encerradas não entram no total (${dados.semanasOcultas.join(', ')}).`}
        </p>
        {semana && (
          <button type="button" onClick={() => aoAbrirSemana(dados.semanas.indexOf(semana))} className="inline-flex items-center gap-1 font-bold text-[#141414] underline decoration-yellow-400 decoration-2 underline-offset-4">
            Abrir a programação desta semana <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {escolha && <Detalhes escolha={escolha} semanas={doPeriodo} periodo={nomeDoPeriodo} margem={margem} aoFechar={() => setEscolha(null)} />}
    </div>
  );
};

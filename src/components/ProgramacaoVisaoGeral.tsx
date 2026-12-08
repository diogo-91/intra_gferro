import React, { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { num, semAcento, type MateriaisProgramacao, type ProgramacaoDoMes, type Quantidade, type SemanaProgramada } from '../programacaoProducao';

// Dashboard > Programação > Material: uma ficha por material, com o que o período escolhido (mês ou semana) precisa.
// Visual: preto e amarelo da GFERRO; a única outra cor é a cor de verdade de cada tinta e forro.

type Unidade = 't' | 'kg' | 'm' | 'tubos';

interface Grupo {
  /** Também é o começo das chaves do consumo de cada pedido. */
  id: 'bobina' | 'bobinaForro' | 'forroPvc' | 'eps' | 'pir' | 'cola' | 'tinta';
  nome: string;
  unidade: Unidade;
  total: (m: MateriaisProgramacao) => number;
  /** Perfis ou cores do material, e como chamá-los. */
  partes?: (m: MateriaisProgramacao) => Quantidade[];
  chamadas?: [string, string];
}

const GRUPOS: Grupo[] = [
  { id: 'bobina', nome: 'Bobina das telhas', unidade: 't', total: (m) => m.bobinaKg, partes: (m) => m.bobinaPorPerfil, chamadas: ['perfil', 'perfis'] },
  { id: 'bobinaForro', nome: 'Bobina do forro', unidade: 't', total: (m) => m.bobinaForroKg ?? 0, partes: (m) => m.bobinaForroPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'tinta', nome: 'Tinta', unidade: 'kg', total: (m) => m.tintaKg, partes: (m) => m.tintaPorCor, chamadas: ['cor', 'cores'] },
  { id: 'forroPvc', nome: 'Forro PVC', unidade: 'm', total: (m) => m.forroPvcM ?? 0, partes: (m) => m.forroPvcPorCor ?? [], chamadas: ['cor', 'cores'] },
  { id: 'eps', nome: 'EPS', unidade: 'm', total: (m) => m.epsM },
  { id: 'pir', nome: 'PIR', unidade: 'm', total: (m) => m.pirM },
  { id: 'cola', nome: 'Cola', unidade: 'tubos', total: (m) => m.colaTubos },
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={aoFechar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-md bg-white text-[#141414] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b-4 border-yellow-400 bg-[#141414] px-5 py-3 text-white">
          <div>
            <h3 className="text-base font-bold">{titulo}: {quantidade(escolha.total, grupo.unidade)}{escolha.caixas ? ` / ${textoDeCaixas(escolha.caixas)}` : ''}</h3>
            <p className="text-xs text-neutral-400">{periodo} · {linhas.length} {linhas.length === 1 ? 'pedido' : 'pedidos'}, do que mais consome para o que menos consome</p>
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded p-1.5 hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-auto pb-2">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-[#d9d5cb] bg-white text-[#5f5b53]">
              <tr><th className="px-5 py-2">Pedido</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Semana</th><th className="px-5 py-2 text-right">Quantidade</th></tr>
            </thead>
            <tbody className="divide-y divide-[#ebe8e1]">
              {linhas.map((l) => (
                <tr key={l.codigo}>
                  <td className="whitespace-nowrap px-5 py-1.5 font-bold">{l.codigo}</td>
                  <td className="max-w-[260px] truncate px-2 py-1.5" title={l.cliente}>{l.cliente}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-[#5f5b53]">{l.semanas.join(', ')}</td>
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
  const medida = grupo.partes ? `${partes.length} ${partes.length === 1 ? singular : plural}` : '';
  return (
    <article className="flex flex-col overflow-hidden rounded-md border border-[#d9d5cb] bg-white text-[#141414]">
      <header className="flex items-baseline justify-between gap-2 bg-[#141414] px-4 py-2">
        <h3 className="text-sm font-bold text-white">{grupo.nome}</h3>
        {!semUso && medida && <span className="text-xs font-semibold text-yellow-400">{medida}</span>}
      </header>

      <div className="px-4 pt-3">
        {semUso ? (
          <p className="pb-3 text-sm text-[#97938a]">Não usa neste período.</p>
        ) : (
          <p className="flex flex-wrap items-baseline gap-x-2">
            <strong className="text-[32px] font-extrabold tabular-nums leading-none tracking-tight">{quantidade(total, grupo.unidade)}</strong>
            {!!caixas && <span className="text-sm font-bold">{textoDeCaixas(caixas)}</span>}
          </p>
        )}
        {doMes !== null && !semUso && <p className="mt-1 text-xs text-[#5f5b53]">{num(doMes * 100)}% do total do mês</p>}
      </div>

      {grupo.partes && partes.length > 0 && (
        <ul className="mx-4 mt-3 divide-y divide-[#ebe8e1] border-t border-[#141414]">
          {aVista.map((x) => {
            const cor = grupo.id === 'bobina' ? undefined : amostra(x.nome);
            const conteudo = (
              <span className={`flex items-center gap-2 py-1.5 text-xs ${x === semCor ? 'font-bold text-[#d4162f]' : ''}`}>
                {grupo.id !== 'bobina' && <i className={`h-3 w-3 shrink-0 border ${cor ? 'border-black/30' : 'border-dashed border-[#97938a]'}`} style={{ background: cor }} aria-hidden="true" />}
                <span className="truncate">{x.nome}</span>
                <b className="ml-auto shrink-0 tabular-nums">{quantidade(x.quantidade, grupo.unidade)}</b>
                {emCaixas && <span className="w-[70px] shrink-0 text-right tabular-nums text-[#5f5b53]">{textoDeCaixas(caixasDeTinta(x.quantidade))}</span>}
              </span>
            );
            return (
              <li key={x.nome}>
                {pedidos === null ? conteudo : (
                  <button type="button" onClick={() => aoDetalhar(x.nome, x.quantidade, emCaixas ? caixasDeTinta(x.quantidade) : undefined)} aria-label={`Ver pedidos: ${grupo.nome} ${x.nome}`} className="block w-full text-left hover:bg-[#fdf6d3]">{conteudo}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {partes.length > PARTES_A_VISTA && (
        <button type="button" aria-expanded={todas} onClick={() => setTodas((v) => !v)} className="mx-4 mt-1 self-start text-xs font-bold text-[#5f5b53] hover:text-[#141414]">
          {todas ? 'Ver menos' : `Ver mais ${partes.length - PARTES_A_VISTA} ${partes.length - PARTES_A_VISTA === 1 ? singular : plural}`}
        </button>
      )}
      {emCaixas && !semUso && <p className="mx-4 mt-2 text-[11px] text-[#97938a]">Caixa de {KG_POR_CAIXA_DE_TINTA} kg, arredondando para cima em cada cor.</p>}
      {semCor && <p className="mx-4 mt-2 text-[11px] font-semibold text-[#d4162f]">{quantidade(semCor.quantidade, grupo.unidade)} ({textoDeCaixas(caixasDeTinta(semCor.quantidade))}) sem cor: definir antes de comprar</p>}

      <footer className="mt-auto">
        {!semUso && pedidos !== null && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 border-t border-[#ebe8e1] py-2.5 text-xs">
            <span className="text-[#5f5b53]">{num(pedidos)} {pedidos === 1 ? 'pedido' : 'pedidos'}</span>
            <button type="button" onClick={() => aoDetalhar(null, total, caixas)} aria-label={`Ver pedidos: ${grupo.nome}`} className="font-bold underline decoration-yellow-400 decoration-2 underline-offset-4 transition-transform active:scale-[0.97]">Ver pedidos</button>
          </div>
        )}
        {(semUso || pedidos === null) && <div className="h-3" />}
      </footer>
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
    return <p className="rounded-md border border-[#d9d5cb] bg-white p-5 text-sm text-[#5f5b53]">Não há semanas a programar neste mês.</p>;
  }

  const somar = (lista: SemanaProgramada[], g: Grupo) => lista.reduce((t, s) => t + g.total(s.materiaisComMargem), 0);
  const partesDoPeriodo = (g: Grupo) => {
    const soma = new Map<string, number>();
    for (const s of doPeriodo) for (const x of g.partes?.(s.materiaisComMargem) ?? []) soma.set(x.nome, (soma.get(x.nome) ?? 0) + x.quantidade);
    return [...soma].map(([nome, qtd]) => ({ nome, quantidade: qtd })).sort((a, b) => b.quantidade - a.quantidade);
  };
  const pedidosDoPeriodo = (g: Grupo) => new Set(doPeriodo.flatMap((s) => s.pedidos).filter((p) => Object.keys(p.consumo ?? {}).some((c) => entra(c, g.id, null))).map((p) => p.numero)).size;

  const botaoDoPeriodo = (ativo: boolean) => `shrink-0 whitespace-nowrap px-4 py-2 text-sm font-bold tabular-nums ${ativo ? 'bg-[#141414] text-yellow-400' : 'bg-white text-[#141414] hover:bg-[#fdf6d3]'}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">{nomeDoPeriodo}{semana && <span className="ml-2 text-sm font-semibold text-[#5f5b53]">{situacao(semana)}</span>}</h2>
          <p className="text-xs text-[#5f5b53]">Material necessário, com {num(margem * 100)}% de segurança e sem descontar o estoque</p>
        </div>
        <div className="flex max-w-full divide-x divide-[#141414] overflow-x-auto rounded-md border border-[#141414]" role="group" aria-label="Período">
          <button type="button" aria-pressed={sel === null} onClick={() => setSel(null)} className={botaoDoPeriodo(sel === null)}>Mês</button>
          {semanas.map((s, i) => (
            <button key={s.inicio} type="button" aria-pressed={sel === i} onClick={() => setSel(i)} className={botaoDoPeriodo(sel === i)}>{periodoDaSemana(s)}</button>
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5f5b53]">
        <p>
          {doPeriodo.some((s) => !s.salva) && 'Semana ainda não gravada pode mudar.'}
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

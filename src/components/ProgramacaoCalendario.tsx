import React, { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Droplet, Layers, Package, PaintRoller, Scissors, Truck, type LucideIcon } from 'lucide-react';
import { SETORES, corteEmDiaSeparado, num, setoresDoDia, type DiaProgramado, type ProgramacaoDoMes, type SemanaProgramada, type SetorId, type UsoSetor } from '../programacaoProducao';

// Dashboard > Programação > Calendário: quanto ainda cabe em cada setor, dia a dia. Livre = capacidade do dia menos o que
// já está programado. No corte, o que conta é o que se corta na data (para a produção do dia seguinte).

export type VisaoCalendario = 'semana' | 'quinzena' | 'mes';
/** O que está aberto no calendário. `foco` = uma data da semana mostrada; vazio = a semana de hoje. */
export interface PosicaoCalendario { visao: VisaoCalendario; foco: string }

const SUPERFICIE = 'rounded-2xl bg-white ring-1 ring-black/[0.06] shadow-[0_10px_30px_-20px_rgba(20,20,20,0.4)]';
const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const VISOES: { id: VisaoCalendario; nome: string }[] = [{ id: 'semana', nome: 'Semana' }, { id: 'quinzena', nome: 'Quinzena' }, { id: 'mes', nome: 'Mês' }];
const ICONES: Record<SetorId, LucideIcon> = { corte: Scissors, corteForro: Layers, pintura: PaintRoller, colagem: Droplet, expedicao: Truck, logistica: Package };

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 1 = segunda ... 6 = sábado, 0 = domingo. */
const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const segundaDe = (iso: string) => somarDias(iso, -((diaDaSemana(iso) + 6) % 7));
const mesVizinho = (mes: string, passo: number) => somarDias(`${mes}-15`, passo * 30).slice(0, 7);
const hojeEmSaoPaulo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const nomeDoMesDe = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1];

/** "Segunda, 07 a Sexta, 11 de Dezembro de 2026" */
function rotuloDoPeriodo(de: string, ate: string) {
  const inicio = `Segunda, ${de.slice(8)}${de.slice(0, 7) === ate.slice(0, 7) ? '' : ` de ${nomeDoMesDe(de)}`}`;
  return `${inicio} a ${DIAS[diaDaSemana(ate) - 1]}, ${ate.slice(8)} de ${nomeDoMesDe(ate)} de ${ate.slice(0, 4)}`;
}

/** Um dia do calendário: o que cada setor faz nele e onde abrir a programação. */
interface Marcado {
  setores: Partial<Record<SetorId, UsoSetor>>;
  gravada: boolean;
  soCorte: boolean;
  /** Posição na programação do mês aberto (-1 = o dia é de uma semana do mês anterior). */
  semana: number;
  dia: number;
}

function marcarDias(semanas: SemanaProgramada[], doMes: SemanaProgramada[]) {
  const marcados = new Map<string, Marcado>();
  for (const s of semanas) {
    const semana = doMes.indexOf(s);
    s.dias.forEach((d: DiaProgramado, dia) => {
      marcados.set(d.dia, { setores: setoresDoDia(d), gravada: !!s.salva, soCorte: false, semana, dia });
      if (corteEmDiaSeparado(d)) {
        marcados.set(d.corte, { setores: { corte: d.setores.corte, corteForro: d.setores.corteForro }, gravada: !!s.salva, soCorte: true, semana, dia: -dia - 1 });
      }
    });
  }
  return marcados;
}

/** Como mostrar um setor num dia: quanto sobra, em texto e em cor. */
function leitura(uso: UsoSetor) {
  const sobra = uso.capacidade - uso.m2; // negativo = passou da capacidade
  const passou = sobra < -0.5;
  const cheio = !passou && sobra < 1;
  const apertado = !passou && sobra < uso.capacidade * 0.02; // poucos metros: quase cheio, não chama atenção
  return {
    passou,
    apertado,
    texto: passou ? `passou ${num(-sobra)} m` : cheio ? 'cheio' : `${num(sobra)} m`,
    cor: passou ? 'text-[#d4162f]' : apertado ? 'font-medium text-[#9a978f]' : 'font-bold',
    dica: `${num(uso.m2)} de ${num(uso.capacidade)} m programados`,
  };
}

/** Preto = ocupado, amarelo = livre. */
const Barra: React.FC<{ uso: UsoSetor; passou: boolean }> = ({ uso, passou }) => (
  <span className={`mt-1 block h-1.5 overflow-hidden rounded-full ${passou ? 'bg-[#e8243c]' : 'bg-yellow-400'}`} aria-hidden="true">
    {!passou && <i className="block h-full bg-[#141414]" style={{ width: `${Math.min(100, uso.ocupacao)}%` }} />}
  </span>
);

/** Setor na semana e na quinzena: um quadro com a faixa lateral amarela quando ainda há espaço. */
const Quadro: React.FC<{ nome: string; uso: UsoSetor }> = ({ nome, uso }) => {
  const l = leitura(uso);
  return (
    <span className="flex items-center gap-2 rounded-xl bg-white px-2 py-1.5 ring-1 ring-black/[0.07]" title={`${nome}: ${l.dica}`}>
      <i className={`w-1 shrink-0 self-stretch rounded-full ${l.passou ? 'bg-[#e8243c]' : l.apertado ? 'bg-[#141414]' : 'bg-yellow-400'}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-medium leading-tight text-[#33322f]">{nome}</span>
        <Barra uso={uso} passou={l.passou} />
      </span>
      <span className={`shrink-0 text-right text-xs tabular-nums ${l.cor}`}>{l.texto}</span>
    </span>
  );
};

/** Setor no mês inteiro: uma linha só, para caber tudo na tela. */
const Linha: React.FC<{ nome: string; uso: UsoSetor }> = ({ nome, uso }) => {
  const l = leitura(uso);
  return (
    <span className="block" title={`${nome}: ${l.dica}`}>
      <span className="flex items-baseline justify-between gap-2 text-[11px] leading-tight">
        <span className="truncate text-[#66635d]">{nome}</span>
        <span className={`shrink-0 tabular-nums ${l.cor}`}>{l.texto}</span>
      </span>
      <Barra uso={uso} passou={l.passou} />
    </span>
  );
};

interface Props {
  dados: ProgramacaoDoMes;
  nomeDoMes: string;
  meses: string[];
  posicao: PosicaoCalendario;
  aoMudar: (posicao: PosicaoCalendario) => void;
  aoMudarMes: (mes: string) => void;
  aoAbrirDia: (semana: number, dia: number) => void;
}

export const ProgramacaoCalendario: React.FC<Props> = ({ dados, nomeDoMes, meses, posicao, aoMudar, aoMudarMes, aoAbrirDia }) => {
  const mes = dados.mes;
  const hoje = hojeEmSaoPaulo();
  const primeiro = `${mes}-01`;
  const { visao } = posicao;
  /** Os primeiros dias do mês podem ser de uma semana que começou no mês anterior. */
  const [anteriores, setAnteriores] = useState<SemanaProgramada[]>([]);
  useEffect(() => {
    setAnteriores([]);
    const antes = mesVizinho(mes, -1);
    if ([0, 1, 6].includes(diaDaSemana(primeiro)) || antes < hoje.slice(0, 7)) return;
    let cancelado = false;
    fetch(`/api/dashboard/programacao?mes=${antes}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((corpo: ProgramacaoDoMes | null) => { if (!cancelado && corpo) setAnteriores(corpo.semanas); })
      .catch(() => {});
    return () => { cancelado = true; };
  }, [mes, dados.geradoEm]);

  const todas = [...anteriores, ...dados.semanas];
  const marcados = marcarDias(todas, dados.semanas);
  const semanasConhecidas = new Set(todas.map((s) => s.inicio));

  // As segundas-feiras das semanas que têm algum dia do mês.
  const segundas: string[] = [];
  for (let s = segundaDe(primeiro); s.slice(0, 7) <= mes; s = somarDias(s, 7)) {
    if ([0, 1, 2, 3, 4, 5].some((k) => { const d = somarDias(s, k); return d.startsWith(mes) && (k < 5 || marcados.has(d)); })) segundas.push(s);
  }

  // Qual trecho está aberto. No fim de semana, "hoje" já é a semana que vai começar.
  const foco = posicao.foco || ([0, 6].includes(diaDaSemana(hoje)) ? somarDias(hoje, 2) : hoje);
  const quantas = visao === 'semana' ? 1 : visao === 'quinzena' ? 2 : segundas.length;
  const achada = segundas.indexOf(segundaDe(foco));
  const doFoco = achada >= 0 ? achada : foco < segundas[0] ? 0 : segundas.length - 1;
  const inicio = Math.max(0, Math.min(doFoco, segundas.length - quantas));
  const abertas = segundas.slice(inicio, inicio + quantas);
  const noPeriodo = (d: string) => visao !== 'mes' || d.startsWith(mes);

  // A coluna de sábado só existe enquanto houver corte de sábado por fazer.
  const comSabado = abertas.some((s) => { const d = somarDias(s, 5); return noPeriodo(d) && d >= hoje && marcados.has(d); });
  const colunas = comSabado ? 6 : 5;
  const dias = abertas.flatMap((s) => Array.from({ length: colunas }, (_, k) => somarDias(s, k)));

  // O que ainda dá para usar no trecho aberto: de hoje em diante.
  const porUsar = dias.filter((d) => noPeriodo(d) && d >= hoje && marcados.has(d));
  const livreNoPeriodo = (setor: SetorId) => porUsar.reduce((t, d) => {
    const u = marcados.get(d)!.setores[setor];
    return u ? t + Math.max(0, u.capacidade - u.m2) : t;
  }, 0);

  const temAntes = inicio > 0 || meses.includes(mesVizinho(mes, -1));
  const temDepois = inicio + quantas < segundas.length || meses.includes(mesVizinho(mes, 1));
  /** Anda uma semana, quinzena ou mês; passando da ponta, troca o mês da tela. */
  const andar = (passo: 1 | -1) => {
    const alvo = inicio + passo * quantas;
    const dentro = passo > 0 ? alvo < segundas.length : inicio > 0;
    if (dentro) return aoMudar({ visao, foco: segundas[Math.max(0, alvo)] });
    aoMudar({ visao, foco: passo > 0 ? somarDias(segundas[segundas.length - 1], 7) : somarDias(segundas[0], -7 * (visao === 'quinzena' ? 2 : 1)) });
    aoMudarMes(mesVizinho(mes, passo));
  };

  const titulo = visao === 'mes'
    ? `${nomeDoMesDe(primeiro)} de ${mes.slice(0, 4)}`
    : rotuloDoPeriodo(abertas[0], somarDias(abertas[abertas.length - 1], 4));
  const grande = visao !== 'mes';
  const botaoSeta = 'flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-black/10 transition hover:bg-[#f1f1ee] active:scale-[0.97] disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <div className="space-y-3">
      <div className={`flex flex-wrap items-center justify-between gap-3 ${SUPERFICIE} px-4 py-3`}>
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold leading-tight tracking-tight">
            <i className="h-2.5 w-2.5 shrink-0 rounded-full bg-yellow-400 ring-4 ring-yellow-400/25" aria-hidden="true" />
            Disponibilidade de {nomeDoMes}
          </h2>
          <p className="mt-1 text-[11px] text-[#66635d]">Metros livres por setor; os totais somam o período aberto, de hoje em diante. No corte, é o que se corta na data, para o dia seguinte.</p>
        </div>
        <div className="flex items-center gap-4 text-[11px] font-medium text-[#66635d]" aria-hidden="true">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#141414]" /> Ocupado</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-yellow-400" /> Livre</span>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Metros livres no período aberto">
        {SETORES.map(({ id, nome }) => {
          const Icone = ICONES[id];
          return (
            <div key={id} className={`flex items-center gap-3 ${SUPERFICIE} px-3 py-3`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#141414] text-yellow-400"><Icone className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0">
                <small className="block truncate text-[11px] font-semibold text-[#66635d]">{nome}</small>
                <strong className="block text-xl font-bold tabular-nums leading-tight tracking-tight">{porUsar.length ? `${num(livreNoPeriodo(id))} m` : '—'}</strong>
                <span className="block truncate text-[10px] text-[#9a978f]">capacidade {num(dados.parametros.capacidadeDiaria[id])} m/dia</span>
              </div>
            </div>
          );
        })}
      </section>

      <div className={`flex flex-wrap items-center justify-between gap-3 ${SUPERFICIE} px-3 py-2`}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => andar(-1)} disabled={!temAntes} aria-label="Período anterior" className={botaoSeta}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" onClick={() => andar(1)} disabled={!temDepois} aria-label="Próximo período" className={botaoSeta}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          <CalendarDays className="ml-1 hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
          <strong className="text-sm font-bold tracking-tight" aria-live="polite">{titulo}</strong>
        </div>
        <div className="flex rounded-full bg-[#f1f1ee] p-0.5" role="group" aria-label="Quanto mostrar">
          {VISOES.map(({ id, nome }) => (
            <button key={id} type="button" aria-pressed={visao === id} onClick={() => aoMudar({ visao: id, foco })} className={`rounded-full px-4 py-1.5 text-xs font-bold transition active:scale-[0.97] ${visao === id ? 'bg-[#141414] text-yellow-400 shadow' : 'text-[#66635d] hover:text-[#141414]'}`}>{nome}</button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto p-0.5 pb-1">
        <div className={`grid gap-2 ${comSabado ? 'min-w-[1080px] grid-cols-6' : grande ? 'min-w-[900px] grid-cols-5' : 'min-w-[820px] grid-cols-5'}`}>
          {!grande && DIAS.slice(0, colunas).map((nome) => <div key={nome} className="px-1 text-[11px] font-semibold text-[#9a978f]">{nome}</div>)}
          {dias.map((d) => {
            if (!noPeriodo(d)) return <div key={d} />;
            const m = marcados.get(d);
            const passado = d < hoje;
            const marca = d === hoje ? 'Hoje' : m?.soCorte ? 'Só corte' : m?.gravada ? 'Gravada' : '';
            const cabecalho = (
              <span className="flex w-full items-center gap-2">
                <b className={`tabular-nums leading-none ${grande ? 'text-xl' : 'text-sm'}`}>{d.slice(8)}</b>
                {grande && <span className="truncate text-[11px] font-semibold text-[#66635d]">{DIAS[diaDaSemana(d) - 1]}{diaDaSemana(d) < 6 && '-feira'}</span>}
                {marca && <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${d === hoje ? 'bg-yellow-400' : 'bg-black/[0.05] text-[#66635d]'}`}>{marca}</span>}
              </span>
            );
            if (!m) {
              const semProducao = diaDaSemana(d) !== 6 && semanasConhecidas.has(segundaDe(d));
              return (
                <div key={d} className="rounded-2xl border border-dashed border-[#dcdad3] p-2.5 text-[#9a978f]">
                  {cabecalho}
                  {diaDaSemana(d) !== 6 && <p className="mt-2 text-[11px]">{semProducao ? 'Sem produção' : passado ? 'Já passou' : 'Sem programação'}</p>}
                </div>
              );
            }
            const conteudo = (
              <>
                {cabecalho}
                <span className={`mt-2 block w-full ${grande ? 'space-y-1.5' : 'space-y-1'}`}>
                  {SETORES.map(({ id, nome }) => {
                    const uso = m.setores[id];
                    const Setor = grande ? Quadro : Linha;
                    return uso && <React.Fragment key={id}><Setor nome={nome} uso={uso} /></React.Fragment>;
                  })}
                </span>
              </>
            );
            const classe = `flex flex-col items-start justify-start rounded-2xl p-2 text-left text-[#141414] ${grande ? 'bg-[#fbfbfa]' : 'bg-white'} ${d === hoje ? 'ring-2 ring-yellow-400' : 'ring-1 ring-black/[0.08]'} ${passado ? 'opacity-50' : ''}`;
            return m.semana < 0
              ? <div key={d} className={classe}>{conteudo}</div>
              : <button key={d} type="button" onClick={() => aoAbrirDia(m.semana, m.dia)} aria-label={`Abrir a programação de ${d.slice(8)}/${d.slice(5, 7)}`} className={`transition hover:ring-2 hover:ring-[#141414] ${classe}`}>{conteudo}</button>;
          })}
        </div>
      </div>

      <p className="text-[11px] text-[#9a978f]">
        Um pedido só cabe num dia se houver espaço em todos os setores que ele usa. Clique num dia para ver os pedidos dele.
        {dados.carteira.sobraPedidos > 0 && ` Ainda há ${dados.carteira.sobraPedidos} pedidos liberados que ficam para depois deste mês.`}
      </p>
    </div>
  );
};

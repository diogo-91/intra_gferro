import React, { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { SETORES, corteEmDiaSeparado, num, setoresDoDia, type DiaProgramado, type ProgramacaoDoMes, type SemanaProgramada, type SetorId, type UsoSetor } from '../programacaoProducao';

// Dashboard > Programação > Calendário: quanto ainda cabe em cada setor, dia a dia. Livre = capacidade do dia menos o que
// já está programado. No corte, o que conta é o que se corta na data (para a produção do dia seguinte).

const SUPERFICIE = 'rounded-2xl bg-white ring-1 ring-black/[0.06] shadow-[0_10px_30px_-20px_rgba(20,20,20,0.4)]';
const COLUNAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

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

/** Metros livres (negativo = passou da capacidade). */
const livre = (u: UsoSetor) => u.capacidade - u.m2;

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

const Linha: React.FC<{ nome: string; uso: UsoSetor }> = ({ nome, uso }) => {
  const sobra = livre(uso);
  const passou = sobra < -0.5;
  const cheio = !passou && sobra < 1;
  const sobrinha = !passou && !cheio && sobra < uso.capacidade * 0.02; // poucos metros: quase cheio, não chama atenção
  return (
    <span className="block" title={`${nome}: ${num(uso.m2)} de ${num(uso.capacidade)} m programados`}>
      <span className="flex items-baseline justify-between gap-2 text-[11px] leading-tight">
        <span className="truncate text-[#66635d]">{nome}</span>
        <b className={`shrink-0 tabular-nums ${passou ? 'text-[#d4162f]' : cheio || sobrinha ? 'font-medium text-[#9a978f]' : ''}`}>
          {passou ? `passou ${num(-sobra)} m` : cheio ? 'cheio' : `${num(sobra)} m`}
        </b>
      </span>
      {/* preto = ocupado, amarelo = livre */}
      <span className={`mt-0.5 block h-1 overflow-hidden rounded-full ${passou ? 'bg-[#e8243c]' : 'bg-yellow-400'}`} aria-hidden="true">
        {!passou && <i className="block h-full bg-[#141414]" style={{ width: `${Math.min(100, uso.ocupacao)}%` }} />}
      </span>
    </span>
  );
};

export const ProgramacaoCalendario: React.FC<{ dados: ProgramacaoDoMes; nomeDoMes: string; aoAbrirDia: (semana: number, dia: number) => void }> = ({ dados, nomeDoMes, aoAbrirDia }) => {
  const mes = dados.mes;
  const hoje = hojeEmSaoPaulo();
  const primeiro = `${mes}-01`;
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

  const doMes: string[] = [];
  for (let d = primeiro; d.startsWith(mes); d = somarDias(d, 1)) doMes.push(d);
  // A coluna de sábado só existe enquanto houver corte de sábado por fazer.
  const comSabado = doMes.some((d) => diaDaSemana(d) === 6 && d >= hoje && marcados.has(d));
  const colunas = comSabado ? 6 : 5;
  const linhas = [...new Set(doMes.map(segundaDe))]
    .map((segunda) => Array.from({ length: colunas }, (_, k) => somarDias(segunda, k)))
    .filter((dias) => dias.some((d) => d.startsWith(mes)));

  // O que ainda dá para usar: de hoje em diante.
  const abertos = doMes.filter((d) => d >= hoje && marcados.has(d));
  const livreNoMes = (setor: SetorId) => abertos.reduce((t, d) => {
    const u = marcados.get(d)!.setores[setor];
    return u ? t + Math.max(0, livre(u)) : t;
  }, 0);

  return (
    <div className="space-y-3">
      <div className={`flex flex-wrap items-center justify-between gap-3 ${SUPERFICIE} px-4 py-2.5`}>
        <div className="flex items-center gap-3">
          <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold leading-tight tracking-tight">Disponibilidade de {nomeDoMes}</h2>
            <p className="text-[11px] text-[#66635d]">Metros livres por setor em cada dia; os totais somam de hoje em diante. No corte, é o que se corta na data, para o dia seguinte.</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-[#66635d]" aria-hidden="true">
          <span className="flex items-center gap-1.5"><i className="h-1.5 w-5 rounded-full bg-[#141414]" /> ocupado</span>
          <span className="flex items-center gap-1.5"><i className="h-1.5 w-5 rounded-full bg-yellow-400" /> livre</span>
        </div>
      </div>

      <section className={`grid grid-cols-2 gap-px overflow-hidden ${SUPERFICIE} !bg-[#efeeeb] sm:grid-cols-3 lg:grid-cols-6`} aria-label="Livre no mês, de hoje em diante">
        {SETORES.map(({ id, nome }) => (
          <div key={id} className="bg-white px-4 py-3">
            <small className="block text-xs font-medium text-[#66635d]">{nome}</small>
            <strong className="mt-1 block text-lg font-bold tabular-nums leading-tight tracking-tight">{num(livreNoMes(id))} m</strong>
            <span className="block text-[11px] text-[#9a978f]">capacidade {num(dados.parametros.capacidadeDiaria[id])} m/dia</span>
          </div>
        ))}
      </section>

      <div className="overflow-x-auto pb-1">
        <div className={`grid gap-2 ${comSabado ? 'min-w-[960px] grid-cols-6' : 'min-w-[820px] grid-cols-5'}`}>
          {COLUNAS.slice(0, colunas).map((nome) => <div key={nome} className="px-1 text-[11px] font-semibold text-[#9a978f]">{nome}</div>)}
          {linhas.flat().map((d) => {
            if (!d.startsWith(mes)) return <div key={d} />;
            const m = marcados.get(d);
            const passado = d < hoje;
            const numero = <b className="text-sm tabular-nums">{d.slice(8)}</b>;
            if (!m) {
              const semProducao = diaDaSemana(d) !== 6 && semanasConhecidas.has(segundaDe(d));
              return (
                <div key={d} className="rounded-xl border border-dashed border-[#e0ded8] p-2.5 text-[#9a978f]">
                  {numero}
                  {diaDaSemana(d) !== 6 && <p className="mt-1 text-[11px]">{semProducao ? 'Sem produção' : passado ? 'Já passou' : 'Sem programação'}</p>}
                </div>
              );
            }
            const marca = d === hoje ? 'hoje' : m.soCorte ? 'só corte' : m.gravada ? 'gravada' : '';
            const conteudo = (
              <>
                <span className="mb-1.5 flex items-center justify-between gap-2">
                  {numero}
                  {marca && <span className={`rounded-full px-2 py-px text-[10px] font-semibold ${d === hoje ? 'bg-yellow-400' : 'bg-[#f1f1ee] text-[#66635d]'}`}>{marca}</span>}
                </span>
                <span className="block space-y-1.5">
                  {SETORES.map(({ id, nome }) => m.setores[id] && <React.Fragment key={id}><Linha nome={nome} uso={m.setores[id]!} /></React.Fragment>)}
                </span>
              </>
            );
            const classe = `rounded-xl bg-white p-2.5 text-left text-[#141414] ${d === hoje ? 'ring-2 ring-yellow-400' : 'ring-1 ring-black/[0.07]'} ${passado ? 'opacity-45' : ''}`;
            return m.semana < 0
              ? <div key={d} className={classe}>{conteudo}</div>
              : <button key={d} type="button" onClick={() => aoAbrirDia(m.semana, m.dia)} aria-label={`Abrir a programação de ${d.slice(8)}/${d.slice(5, 7)}`} className={`flex flex-col justify-start transition hover:ring-2 hover:ring-[#141414] ${classe}`}>{conteudo}</button>;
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

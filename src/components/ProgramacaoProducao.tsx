import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarRange, Factory, Loader2, Package, Printer, RefreshCw, Truck } from 'lucide-react';
import {
  SETORES,
  type CargaDoDia,
  type DiaProgramado,
  type GrupoProgramacao,
  type MateriaisProgramacao,
  type ProgramacaoDoMes,
  type SemanaProgramada,
  type UsoDosSetores,
} from '../programacaoProducao';

// Dashboard > Programação: a proposta de programação de produção do agente de PCP, calculada pelo serviço de pedidos
// (nomus-local) com a carteira do Nomus e as regras da GFERRO (30 t de bobina por semana, 30% antigos × 70% novos,
// 70% com recebível, capacidade por setor). Só leitura: o PCP confere e aprova; nada é gravado.

const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const num = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const nomeDoDia = (iso: string) => DIAS[new Date(`${iso}T12:00:00`).getDay()];
const pct = (parte: number, total: number) => (total ? Math.round((parte / total) * 100) : 0);

function mesesDisponiveis(): { id: string; nome: string }[] {
  const hoje = new Date();
  return [0, 1, 2].map((k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() + k, 1);
    return { id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, nome: `${NOMES_MES[d.getMonth()]}/${d.getFullYear()}` };
  });
}

// ---- Peças ----

const Cartao: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-2xl border border-[#edf0f6] bg-white p-5 text-[#0b1f4a] shadow-sm ${className}`}>{children}</div>
);

const Indicador: React.FC<{ rotulo: string; valor: string; detalhe?: string; alerta?: boolean }> = ({ rotulo, valor, detalhe, alerta }) => (
  <div className="rounded-2xl border border-[#edf0f6] bg-white p-4 text-[#0b1f4a] shadow-sm">
    <small className="block text-xs font-semibold text-[#566179]">{rotulo}</small>
    <strong className={`mt-1 block text-2xl font-black tabular-nums leading-tight ${alerta ? 'text-[#d4162f]' : ''}`}>{valor}</strong>
    {detalhe && <span className="mt-0.5 block text-xs text-[#566179]">{detalhe}</span>}
  </div>
);

function corDaBarra(ocupacao: number) {
  if (ocupacao > 100) return 'bg-[#e8243c]';
  if (ocupacao >= 95) return 'bg-[#f59a14]';
  return 'bg-[#0b5fd6]';
}

const BarrasSetores: React.FC<{ setores: UsoDosSetores; compacto?: boolean; rotulos?: Partial<Record<string, string>> }> = ({ setores, compacto, rotulos }) => (
  <div className={`grid gap-3 ${compacto ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6' : 'grid-cols-1 sm:grid-cols-3 xl:grid-cols-6'}`}>
    {SETORES.map(({ id, nome }) => {
      const u = setores[id];
      return (
        <div key={id} title={`${nome}: ${num(u.m2)} de ${num(u.capacidade)} m`}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-bold">{nome}{rotulos?.[id] && <span className="font-medium text-[#566179]"> · {rotulos[id]}</span>}</span>
            <span className={`font-bold tabular-nums ${u.ocupacao >= 95 ? 'text-[#b45309]' : 'text-[#566179]'}`}>{num(u.ocupacao, 0)}%</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#e6e9f0]">
            <i className={`block h-full rounded-full ${corDaBarra(u.ocupacao)}`} style={{ width: `${Math.min(100, u.ocupacao)}%` }} />
          </div>
          <span className="mt-0.5 block text-[11px] tabular-nums text-[#566179]">{num(u.m2)} / {num(u.capacidade)} m</span>
        </div>
      );
    })}
  </div>
);

const ListaQtd: React.FC<{ titulo: string; total: string; itens: { nome: string; quantidade: number }[]; unidade: string; casas?: number }> = ({ titulo, total, itens, unidade, casas = 0 }) => (
  <div className="rounded-xl bg-[#f6f8fc] p-3">
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs font-bold text-[#566179]">{titulo}</span>
      <strong className="text-base font-black tabular-nums">{total}</strong>
    </div>
    {itens.length > 0 && (
      <ul className="mt-1.5 space-y-0.5 text-xs">
        {itens.map((x) => (
          <li key={x.nome} className="flex justify-between gap-2"><span className="truncate">{x.nome}</span><span className="shrink-0 tabular-nums">{num(x.quantidade, casas)} {unidade}</span></li>
        ))}
      </ul>
    )}
  </div>
);

const Materiais: React.FC<{ m: MateriaisProgramacao }> = ({ m }) => (
  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
    <ListaQtd titulo="Bobina" total={`${num(m.bobinaKg)} kg`} itens={m.bobinaPorPerfil} unidade="kg" />
    <ListaQtd titulo="Chapa forro" total={`${num(m.chapaForroM)} m`} itens={m.chapaForroPorCor} unidade="m" />
    <ListaQtd titulo="Isolante e cola" total={`${num(m.colaTubos)} tubos`} itens={[{ nome: 'EPS (m)', quantidade: m.epsM }, { nome: 'PIR (m)', quantidade: m.pirM }].filter((x) => x.quantidade > 0)} unidade="" />
    <ListaQtd titulo="Tinta" total={`${num(m.tintaKg, 1)} kg`} itens={m.tintaPorCor} unidade="kg" casas={1} />
  </div>
);

const Grupos: React.FC<{ semana: SemanaProgramada }> = ({ semana }) => {
  const [aba, setAba] = useState<'porPerfil' | 'porCor' | 'porRegiao'>('porRegiao');
  const grupos: GrupoProgramacao[] = semana.grupos[aba];
  return (
    <Cartao>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Pedidos da semana agrupados</h2>
        <div className="flex rounded-lg bg-[#eef2f9] p-0.5 text-xs font-bold">
          {([['porRegiao', 'Rota / região'], ['porPerfil', 'Perfil'], ['porCor', 'Cor']] as const).map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => setAba(id)} className={`rounded-md px-3 py-1.5 ${aba === id ? 'bg-white text-[#0b5fd6] shadow-sm' : 'text-[#566179]'}`}>{rotulo}</button>
          ))}
        </div>
      </div>
      <div className="mt-3 divide-y divide-[#edf0f6]">
        {grupos.map((g) => (
          <div key={g.nome} className="grid grid-cols-1 gap-1 py-2 text-sm md:grid-cols-[220px_1fr]">
            <div>
              <b>{g.nome}</b>
              <span className="block text-xs text-[#566179]">{g.pedidos.length} pedidos · {num(g.bobinaKg)} kg · {num(g.metros)} m²</span>
            </div>
            <div className="text-xs leading-relaxed text-[#2b3550]">
              {[...g.pedidos].sort((a, b) => a.codigo.localeCompare(b.codigo)).map((p) => (
                <span key={p.codigo} className="mr-1.5 inline-block" title={`${p.cliente} · ${num(p.bobinaKg)} kg`}>
                  {p.codigo.replace('PD ', '')}{aba === 'porRegiao' && p.rota ? <span className="text-[#8a93a8]"> r{p.rota}</span> : null}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Cartao>
  );
};

const avaliarTransportadora = (c: CargaDoDia) => c.km > 600 && c.kg < 2000;

const Dia: React.FC<{ dia: DiaProgramado; margem: number }> = ({ dia, margem }) => {
  const totalKm = dia.cargas.reduce((t, c) => t + c.km, 0);
  const totalDiesel = dia.cargas.reduce((t, c) => t + c.diesel, 0);
  return (
    <div className="space-y-3">
      <Cartao>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-black">Produção de {nomeDoDia(dia.dia).toLowerCase()}, {dataBr(dia.dia)}</h3>
          <span className="text-sm text-[#566179]">{dia.pedidos.length} pedidos · {num(dia.bobinaKg)} kg de bobina · {num(dia.m2)} m²</span>
        </div>
        <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <li className="rounded-full bg-[#fff4d6] px-2.5 py-1 text-[#8a5a00]">1. Corte: {nomeDoDia(dia.corte).toLowerCase()}, {diaCurto(dia.corte)}</li>
          <li className="text-[#8a93a8]" aria-hidden="true">›</li>
          <li className="rounded-full bg-[#eaf3ff] px-2.5 py-1 text-[#0b5fd6]">2. Pintura, colagem e expedição: {nomeDoDia(dia.dia).toLowerCase()}, {diaCurto(dia.dia)}</li>
          <li className="text-[#8a93a8]" aria-hidden="true">›</li>
          <li className="rounded-full bg-[#e7f8ef] px-2.5 py-1 text-[#0f7a45]">3. Carrega: {nomeDoDia(dia.carrega).toLowerCase()}, {diaCurto(dia.carrega)}</li>
        </ol>
        <p className="mt-1.5 text-xs text-[#566179]">Regiões: {dia.regioes.join(', ') || '—'}</p>
        <div className="mt-4"><BarrasSetores setores={dia.setores} compacto rotulos={{ corte: `${nomeDoDia(dia.corte).slice(0, 3).toLowerCase()} ${diaCurto(dia.corte)}`, corteForro: `${nomeDoDia(dia.corte).slice(0, 3).toLowerCase()} ${diaCurto(dia.corte)}` }} /></div>
        <h4 className="mt-5 text-sm font-bold">Material do dia <span className="font-medium text-[#566179]">(com {num(margem * 100)}% de segurança; a bobina precisa estar no corte, {nomeDoDia(dia.corte).toLowerCase()} {diaCurto(dia.corte)})</span></h4>
        <div className="mt-2"><Materiais m={dia.materiaisComMargem} /></div>
      </Cartao>

      <Cartao className="overflow-hidden p-0">
        <div className="flex items-center gap-2 px-5 pt-4">
          <Factory className="h-4 w-4 text-[#0b5fd6]" aria-hidden="true" />
          <h4 className="text-sm font-bold">O que será produzido <span className="font-medium text-[#566179]">(na ordem: perfil, depois cor do claro ao escuro)</span></h4>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-[#f6f8fc] text-[11px] uppercase tracking-wide text-[#566179]">
              <tr>
                <th className="px-3 py-2">#</th><th className="px-3 py-2">Pedido</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Destino</th>
                <th className="px-3 py-2 text-right">Rota</th><th className="px-3 py-2">Perfil</th><th className="px-3 py-2">Cor</th><th className="px-3 py-2">Prazo</th>
                <th className="px-3 py-2 text-right">Telha (m²)</th><th className="px-3 py-2 text-right">Bobina (kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f6]">
              {dia.pedidos.map((p, i) => (
                <tr key={p.codigo} className={p.novo ? 'bg-[#eaf3ff]' : ''}>
                  <td className="px-3 py-1.5 tabular-nums text-[#8a93a8]">{i + 1}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 font-bold">
                    {p.codigo}
                    {p.parte && <span className="ml-1 rounded bg-[#f59a14] px-1 py-px text-[9px] font-bold text-white" title={`Pedido maior que a capacidade de um dia, dividido em ${p.parte.de} dias; cada parte carrega no dia útil seguinte`}>PARTE {p.parte.numero}/{p.parte.de}</span>}
                    {p.novo && <span className="ml-1 rounded bg-[#0b5fd6] px-1 py-px text-[9px] font-bold text-white">NOVO</span>}
                    {!p.temRecebivel && <span className="ml-1 rounded bg-neutral-200 px-1 py-px text-[9px] font-bold text-neutral-600" title="Sem valor a receber na entrega">QUITADO</span>}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-1.5" title={p.cliente}>{p.cliente}</td>
                  <td className="px-3 py-1.5">{p.cidade || <span className="text-[#d4162f]">cidade não informada</span>}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{p.rotaNumero ?? '—'}</td>
                  <td className="px-3 py-1.5">{p.perfil}</td>
                  <td className="px-3 py-1.5">{p.cor}</td>
                  <td className="whitespace-nowrap px-3 py-1.5">{dataBr(p.prazo)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(p.m2)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(p.bobinaKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Cartao className="overflow-hidden p-0">
        <div className="flex items-center gap-2 px-5 pt-4">
          <Truck className="h-4 w-4 text-[#0b5fd6]" aria-hidden="true" />
          <h4 className="text-sm font-bold">Para onde vai — cargas que saem {nomeDoDia(dia.carrega).toLowerCase()}, {diaCurto(dia.carrega)}</h4>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-[#f6f8fc] text-[11px] uppercase tracking-wide text-[#566179]">
              <tr>
                <th className="px-3 py-2">Rota</th><th className="px-3 py-2">Paradas (na ordem de entrega)</th><th className="px-3 py-2 text-right">Pedidos</th>
                <th className="px-3 py-2 text-right">Carga (kg)</th><th className="px-3 py-2 text-right">Km</th><th className="px-3 py-2 text-right">Diesel (l)</th>
                <th className="px-3 py-2 text-right">Diesel</th><th className="px-3 py-2 text-right">Pedágio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f6]">
              {dia.cargas.map((c) => (
                <tr key={c.rota} className={avaliarTransportadora(c) ? 'bg-[#fde8e9]' : ''}>
                  <td className="px-3 py-1.5 font-bold">
                    {c.rota}
                    {avaliarTransportadora(c) && <span className="block text-[10px] font-semibold text-[#d4162f]">avaliar transportadora</span>}
                  </td>
                  <td className="px-3 py-1.5">
                    {c.paradas.map((x) => `${x.cidade} (${x.entregas})`).join(' › ') || '—'}
                    {c.semCoordenada.length > 0 && <span className="text-[#b45309]"> · sem localização: {c.semCoordenada.join(', ')}</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{c.pedidos}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(c.kg)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(c.km)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(c.litros)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{moeda(c.diesel)}</td>
                  <td className="px-3 py-1.5 text-right text-[#8a93a8]">{c.pedagio == null ? 'pendente' : moeda(c.pedagio)}</td>
                </tr>
              ))}
              <tr className="bg-[#f6f8fc] font-bold">
                <td className="px-3 py-2">Total do dia</td><td />
                <td className="px-3 py-2 text-right tabular-nums">{dia.cargas.reduce((t, c) => t + c.pedidos, 0)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{num(dia.cargas.reduce((t, c) => t + c.kg, 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{num(totalKm)}</td><td />
                <td className="px-3 py-2 text-right tabular-nums">{moeda(totalDiesel)}</td>
                <td className="px-3 py-2 text-right text-[#8a93a8]">pendente</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Cartao>
    </div>
  );
};

// ---- Tela ----

export const ProgramacaoProducao: React.FC = () => {
  const meses = useMemo(mesesDisponiveis, []);
  const [mes, setMes] = useState(meses[0].id);
  const [dados, setDados] = useState<ProgramacaoDoMes | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [semanaSel, setSemanaSel] = useState(0);
  const [diaSel, setDiaSel] = useState(0);

  const carregar = useCallback(async (m: string) => {
    setCarregando(true);
    setErro('');
    try {
      const resposta = await fetch(`/api/dashboard/programacao?mes=${m}`, { credentials: 'include' });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível calcular a programação.');
      setDados(corpo);
      setSemanaSel(0);
      setDiaSel(0);
    } catch (e: any) {
      setDados(null);
      setErro(e?.message || 'Não foi possível calcular a programação.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(mes); }, [mes, carregar]);

  const semana = dados?.semanas[semanaSel] ?? null;
  const dia = semana?.dias[diaSel] ?? null;
  const p = dados?.parametros;
  const totalMes = useMemo(() => {
    const s = dados?.semanas ?? [];
    const cargas = s.flatMap((x) => x.dias.flatMap((d) => d.cargas));
    return {
      pedidos: s.reduce((t, x) => t + x.pedidos.length, 0),
      bobinaKg: s.reduce((t, x) => t + x.bobinaKg, 0),
      m2: s.reduce((t, x) => t + x.metrosDeTelha, 0),
      aReceber: s.reduce((t, x) => t + x.aReceber, 0),
      viagens: cargas.length,
      km: cargas.reduce((t, c) => t + c.km, 0),
      diesel: cargas.reduce((t, c) => t + c.diesel, 0),
    };
  }, [dados]);
  const logisticaSemana = useMemo(() => {
    const cargas = semana?.dias.flatMap((d) => d.cargas) ?? [];
    return { viagens: cargas.length, km: cargas.reduce((t, c) => t + c.km, 0), diesel: cargas.reduce((t, c) => t + c.diesel, 0), avaliar: cargas.filter(avaliarTransportadora).length };
  }, [semana]);

  return (
    <div className="space-y-4 pb-12 text-[#0b1f4a]">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black"><CalendarRange className="h-6 w-6 text-[#0b5fd6]" aria-hidden="true" /> Programação de Produção</h1>
          <p className="mt-1 max-w-3xl text-sm text-[#566179]">
            Proposta do agente de PCP com a carteira do Nomus{dados?.ultimaSync ? ` (sincronizada em ${new Date(dados.ultimaSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})` : ''}.
            É só uma proposta: nada é gravado no sistema nem no Nomus, e o PCP confere antes de valer.
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <select value={mes} onChange={(e) => setMes(e.target.value)} className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-bold text-[#0b5fd6]" aria-label="Mês da programação">
            {meses.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <button type="button" onClick={() => carregar(mes)} disabled={carregando} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-neutral-50 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} aria-hidden="true" /> Recalcular
          </button>
          <button type="button" onClick={() => window.print()} disabled={!dados} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-neutral-50 disabled:opacity-50">
            <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
          </button>
        </div>
      </header>

      {p && (
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {[
            `${num(p.bobinaKgPorSemana / 1000)} t de bobina por semana`,
            `até ${num(p.maximoAntigos * 100)}% antigos (antes de ${dataBr(p.dataDeCorte)})`,
            `mínimo ${num(p.minimoComRecebivel * 100)}% com recebível`,
            ...SETORES.map((s) => `${s.nome} ${num(p.capacidadeDiaria[s.id])} m/dia`),
            `material +${num(p.margemDeMaterial * 100)}%`,
          ].map((t) => <span key={t} className="rounded-full bg-[#eef2f9] px-2.5 py-1 text-[#2b3550]">{t}</span>)}
        </div>
      )}

      {erro && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
        </div>
      )}

      {carregando && !dados && (
        <div className="flex items-center gap-2 rounded-xl bg-white px-4 py-6 text-sm text-[#566179] shadow-sm">
          <Loader2 className="h-5 w-5 animate-spin text-[#0b5fd6]" aria-hidden="true" /> Calculando a programação com a carteira do Nomus...
        </div>
      )}

      {dados && (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador rotulo="Pedidos programados no mês" valor={num(totalMes.pedidos)} detalhe={`${dados.semanas.length} semanas · ${num(totalMes.m2)} m² de telha`} />
            <Indicador rotulo="Bobina programada" valor={`${num(totalMes.bobinaKg / 1000, 1)} t`} detalhe={`carteira: ${num(dados.carteira.bobinaKg / 1000, 1)} t em ${dados.carteira.pedidos} pedidos`} />
            <Indicador rotulo="A receber na entrega" valor={moeda(totalMes.aReceber)} detalhe="dos pedidos programados" />
            <Indicador rotulo="Logística estimada" valor={moeda(totalMes.diesel)} detalhe={`${totalMes.viagens} viagens · ${num(totalMes.km)} km · pedágio pendente`} />
          </section>
          {dados.carteira.sobraPedidos > 0 && (
            <p className="text-xs text-[#566179]">
              Ficam para depois: <b>{dados.carteira.sobraPedidos} pedidos</b> ({num(dados.carteira.sobraBobinaKg / 1000, 1)} t de bobina).
              {dados.semanasOcultas.length > 0 && ` Semanas encerradas não aparecem (${dados.semanasOcultas.join(', ')}).`}
            </p>
          )}

          {dados.semanas.length === 0 && (
            <Cartao><p className="text-sm text-[#566179]">Não há semanas a programar neste mês (as semanas encerradas não são recalculadas).</p></Cartao>
          )}

          {dados.semanas.length > 0 && (
            <nav className="flex gap-2 overflow-x-auto print:hidden" aria-label="Semanas">
              {dados.semanas.map((s, i) => (
                <button
                  key={s.nome}
                  type="button"
                  onClick={() => { setSemanaSel(i); setDiaSel(0); }}
                  className={`shrink-0 rounded-xl border px-4 py-2 text-left text-sm transition ${i === semanaSel ? 'border-[#0b5fd6] bg-[#0b5fd6] text-white shadow' : 'border-[#e3e7ef] bg-white hover:border-[#0b5fd6]'}`}
                >
                  <b className="block">{s.nome.split(' (')[0]}{s.emAndamento && <span className={`ml-1.5 rounded px-1 py-px text-[9px] font-bold ${i === semanaSel ? 'bg-white text-[#0b5fd6]' : 'bg-[#f59a14] text-white'}`}>EM ANDAMENTO</span>}</b>
                  <span className={`text-xs ${i === semanaSel ? 'text-blue-100' : 'text-[#566179]'}`}>{s.nome.match(/\((.*)\)/)?.[1]} · {s.pedidos.length} ped · {num(s.ocupacao)}%</span>
                </button>
              ))}
            </nav>
          )}

          {semana && (
            <>
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Indicador rotulo="Pedidos" valor={num(semana.pedidos.length)} detalhe={`${semana.novos} novos · ${semana.antigos} antigos`} />
                <Indicador rotulo="Antigos" valor={`${pct(semana.antigos, semana.pedidos.length)}%`} detalhe={`meta: até ${num((p?.maximoAntigos ?? 0.3) * 100)}%`} alerta={pct(semana.antigos, semana.pedidos.length) > (p?.maximoAntigos ?? 0.3) * 100} />
                <Indicador rotulo="Com recebível" valor={`${pct(semana.comRecebivel, semana.pedidos.length)}%`} detalhe={`${semana.comRecebivel} de ${semana.pedidos.length} · meta ${num((p?.minimoComRecebivel ?? 0.7) * 100)}%`} alerta={semana.comRecebivel / Math.max(1, semana.pedidos.length) < (p?.minimoComRecebivel ?? 0.7) - 1e-9} />
                <Indicador rotulo="Bobina" valor={`${num(semana.bobinaKg)} kg`} detalhe={`${num(semana.ocupacao, 1)}% das ${num((p?.bobinaKgPorSemana ?? 30000) / 1000)} t · ${num(semana.metrosDeChapa)} m de chapa`} />
                <Indicador rotulo="Telha" valor={`${num(semana.metrosDeTelha)} m²`} detalhe={`${moeda(semana.aReceber)} a receber`} />
              </section>

              {semana.avisos.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {semana.avisos.map((a) => <p key={a} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{a}</p>)}
                </div>
              )}

              <Cartao>
                <h2 className="text-base font-bold">Capacidade da semana por setor</h2>
                <p className="mb-3 text-xs text-[#566179]">
                  Metros programados frente à capacidade × {semana.dias.length} dias úteis (sem feriados). O setor perto de 100% é o gargalo.
                  O corte é adiantado em 1 dia: corta de {nomeDoDia(semana.dias[0].corte).toLowerCase()} {diaCurto(semana.dias[0].corte)} a {nomeDoDia(semana.dias[semana.dias.length - 1].corte).toLowerCase()} {diaCurto(semana.dias[semana.dias.length - 1].corte)}.
                </p>
                <BarrasSetores setores={semana.setores} />
              </Cartao>

              <Cartao>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold"><Package className="h-4 w-4 text-[#0b5fd6]" aria-hidden="true" /> Material da semana <span className="text-sm font-medium text-[#566179]">(com {num((p?.margemDeMaterial ?? 0.1) * 100)}% de segurança)</span></h2>
                  <span className="text-xs text-[#566179]">sem margem: {num(semana.materiais.bobinaKg)} kg de bobina · não desconta o estoque</span>
                </div>
                <div className="mt-3"><Materiais m={semana.materiaisComMargem} /></div>
              </Cartao>

              <Grupos semana={semana} />

              <Cartao className="print:hidden">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold">Programação diária</h2>
                  <span className="text-xs text-[#566179]">
                    Logística da semana: {logisticaSemana.viagens} viagens · {num(logisticaSemana.km)} km · {moeda(logisticaSemana.diesel)} de diesel · pedágio pendente
                    {logisticaSemana.avaliar > 0 && <b className="text-[#d4162f]"> · {logisticaSemana.avaliar} carga(s) para avaliar transportadora</b>}
                  </span>
                </div>
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {semana.dias.map((d, i) => (
                    <button
                      key={d.dia}
                      type="button"
                      onClick={() => setDiaSel(i)}
                      className={`w-[180px] shrink-0 rounded-xl border px-3 py-2 text-left text-sm ${i === diaSel ? 'border-[#0b5fd6] bg-[#eaf3ff]' : 'border-[#e3e7ef] bg-white hover:border-[#0b5fd6]'}`}
                    >
                      <b className="block">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</b>
                      <span className="block text-[11px] font-semibold text-[#8a5a00]">corte {nomeDoDia(d.corte).slice(0, 3).toLowerCase()} {diaCurto(d.corte)}</span>
                      <span className="block text-xs text-[#566179]">{d.pedidos.length} pedidos · {num(d.m2)} m²</span>
                      <span className="block truncate text-[11px] text-[#8a93a8]">{d.regioes.join(', ')}</span>
                    </button>
                  ))}
                </div>
              </Cartao>
              {dia && (
                <>
                  <div className="print:hidden"><Dia dia={dia} margem={p?.margemDeMaterial ?? 0.1} /></div>
                  {/* Na impressão saem todos os dias da semana. */}
                  <div className="hidden space-y-6 print:block">{semana.dias.map((d) => <Dia key={d.dia} dia={d} margem={p?.margemDeMaterial ?? 0.1} />)}</div>
                </>
              )}

              <p className="text-[11px] text-[#8a93a8]">
                Logística estimada: distância em linha reta × {num(dados.logistica.fatorDeEstrada, 1)} + {dados.logistica.kmUrbanoPorEntregaExtra} km por entrega extra na mesma cidade;
                diesel a {moeda(dados.logistica.precoDiesel)}/l e {num(dados.logistica.kmPorLitro, 1)} km/l (provisórios até a GFERRO informar os reais); pedágio pendente até a chave do Google Routes.
                Uma viagem por rota em cada dia de carregamento; a capacidade dos caminhões ainda não está cadastrada.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
};

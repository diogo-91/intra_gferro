import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BarChart3, Calculator, CalendarDays, CircleCheck, Handshake, Landmark, Lightbulb, Package, ShoppingCart, TrendingUp, Wallet } from 'lucide-react';
import { agruparPorMes, diasDoPeriodo, PERIODO_PADRAO, PERIODOS_EM_DIAS, type RespostaVendasDoFluxo } from '../fluxoDeCaixa';

// Fluxo de Caixa (Dashboard Financeiro). Por enquanto só as vendas têm valor: o dinheiro que entrou dos pedidos em cada
// dia (não o valor do pedido). Os outros lugares de número mostram "—".

const VAZIO = '—';

const ROTULO_DAS_ENTRADAS = 'Total Entradas (Vendas)';

const CARTOES = [
  { rotulo: 'Saldo Inicial', icone: Wallet, fundo: 'border-yellow-300 bg-yellow-50', cor: 'text-yellow-600', titulo: 'text-neutral-900' },
  { rotulo: ROTULO_DAS_ENTRADAS, icone: TrendingUp, fundo: 'border-emerald-200 bg-emerald-50', cor: 'text-emerald-600', titulo: 'text-emerald-900' },
  { rotulo: 'Total Recebíveis', icone: Handshake, fundo: 'border-violet-200 bg-violet-50', cor: 'text-violet-600', titulo: 'text-violet-900' },
  { rotulo: 'Matéria Prima (Boleto)', icone: Package, fundo: 'border-orange-200 bg-orange-50', cor: 'text-orange-600', titulo: 'text-orange-900' },
  { rotulo: 'Total Custos', icone: Calculator, fundo: 'border-red-200 bg-red-50', cor: 'text-red-600', titulo: 'text-red-900' },
];

const LINHAS = [
  { rotulo: 'Saldo Inicial', icone: Wallet, cor: 'text-emerald-600' },
  { rotulo: 'Vendas', icone: ShoppingCart, cor: 'text-yellow-500' },
  { rotulo: 'Recebíveis', icone: Handshake, cor: 'text-violet-600' },
  { rotulo: 'Matéria Prima (Boleto)', icone: Package, cor: 'text-orange-500' },
  { rotulo: 'Custos', icone: Calculator, cor: 'text-red-500' },
];

const LEGENDA = [
  ['Vendas', 'bg-yellow-400'], ['Recebíveis', 'bg-violet-600'], ['Matéria Prima', 'bg-orange-500'], ['Custos', 'bg-red-500'], ['Saldo Final', 'bg-neutral-900'],
];

const RESUMO = [
  { rotulo: 'Entradas Totais', icone: TrendingUp, cor: 'text-emerald-600' },
  { rotulo: 'Recebíveis', icone: Handshake, cor: 'text-violet-600' },
  { rotulo: 'Matéria Prima', icone: Package, cor: 'text-orange-500' },
  { rotulo: 'Custos', icone: Calculator, cor: 'text-red-500' },
];

const hojeAqui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Nas colunas dos dias, sem centavos, para caber. */
const semCentavos = (v: number) => Math.round(v).toLocaleString('pt-BR');
const dataBr = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const diaMes = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

/** Grade do gráfico, sem a linha: cinco marcas do período no eixo de baixo. */
function GraficoVazio({ dias }: { dias: number }) {
  const marcas = [1, ...[1, 2, 3, 4, 5].map((i) => Math.round((dias * i) / 5))];
  const x = (dia: number) => 40 + ((dia - 1) / (dias - 1)) * 640;
  return (
    <svg viewBox="0 0 720 200" className="mt-2 h-36 w-full" role="img" aria-label={`Gráfico do saldo final em ${dias} dias, ainda sem dados`}>
      {[10, 60, 110, 160].map((y) => <line key={y} x1="40" x2="680" y1={y} y2={y} stroke="#e5e5e5" />)}
      {marcas.map((dia) => (
        <g key={dia}>
          <line x1={x(dia)} x2={x(dia)} y1="10" y2="160" stroke="#f5f5f5" />
          <text x={x(dia)} y="183" textAnchor="middle" fontSize="11" fill="#525252">Dia {dia}</text>
        </g>
      ))}
      <text x="360" y="90" textAnchor="middle" fontSize="13" fill="#a3a3a3">Sem dados ainda</text>
    </svg>
  );
}

export function FluxoDeCaixa() {
  const [quantidade, setQuantidade] = useState<number>(PERIODO_PADRAO);
  // Começa no dia 1º do mês, para aparecer o que já entrou.
  const [inicio, setInicio] = useState(() => `${hojeAqui().slice(0, 8)}01`);
  const [vendas, setVendas] = useState<RespostaVendasDoFluxo | null>(null);
  const [erro, setErro] = useState('');
  const hoje = hojeAqui();
  const dias = useMemo(() => diasDoPeriodo(inicio, quantidade), [inicio, quantidade]);
  const meses = useMemo(() => agruparPorMes(dias), [dias]);

  useEffect(() => {
    let ativo = true;
    let espera: ReturnType<typeof setTimeout>;
    setVendas(null);
    setErro('');
    const buscar = async () => {
      try {
        const resposta = await fetch(`/api/financeiro/fluxo-caixa/vendas?inicio=${inicio}`);
        const corpo = await resposta.json().catch(() => null);
        if (!resposta.ok || !corpo) throw new Error(corpo?.error || `Não foi possível carregar (o servidor respondeu ${resposta.status}).`);
        if (!ativo) return;
        setVendas(corpo);
        setErro('');
        espera = setTimeout(buscar, corpo.carregando ? 4_000 : 5 * 60_000);
      } catch (e: any) {
        if (ativo) setErro(e.message);
      }
    };
    void buscar();
    return () => { ativo = false; clearTimeout(espera); };
  }, [inicio]);

  const lido = !!vendas && !vendas.carregando;
  // Só o que entrou até hoje e cabe no período escolhido.
  const totalVendas = dias.reduce((soma, d) => soma + (vendas?.porDia[d]?.valor ?? 0), 0);
  const textoDoTotal = lido ? reais(totalVendas) : erro ? `R$ ${VAZIO}` : 'lendo…';
  const celulaDeVendas = (dia: string) => {
    if (dia > hoje) return { texto: VAZIO, dica: undefined };
    if (!lido) return { texto: erro ? VAZIO : '…', dica: undefined };
    const doDia = vendas.porDia[dia];
    if (!doDia) return { texto: '0', dica: `${dataBr(dia)}: nada entrou` };
    return { texto: semCentavos(doDia.valor), dica: `${dataBr(dia)}: ${reais(doDia.valor)} de ${doDia.pedidos} ${doDia.pedidos === 1 ? 'pedido' : 'pedidos'}` };
  };

  const caixa = 'flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 shadow-sm';
  const painel = 'min-w-0 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm';
  const tituloDoPainel = 'flex items-center gap-1.5 text-xs font-black text-neutral-900';
  const primeiraColuna = 'sticky left-0 z-10 w-36 min-w-36 border-r border-neutral-200 px-2 text-left';

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500">Dashboard › Financeiro › <b className="text-neutral-900">Fluxo de Caixa</b></span>
          <h1 className="text-xl font-black leading-tight tracking-tight text-neutral-900">Fluxo de Caixa</h1>
          <p className="text-xs text-neutral-500">Acompanhe sua movimentação financeira em tempo real</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={caixa}>
            <CalendarDays className="h-3.5 w-3.5 text-neutral-900" aria-hidden="true" />
            <span className="text-[11px] font-semibold text-neutral-500">Período</span>
            <select value={quantidade} onChange={(e) => setQuantidade(Number(e.target.value))} className="bg-transparent text-xs font-bold text-neutral-900 focus:outline-none">
              {PERIODOS_EM_DIAS.map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>
          <div className={caixa}>
            <CalendarDays className="h-3.5 w-3.5 text-neutral-900" aria-hidden="true" />
            <input type="date" defaultValue={inicio} aria-label="Início do período" onChange={(e) => { if (e.target.value >= '2024-01-01') setInicio(e.target.value); }} className="bg-transparent text-xs font-bold tabular-nums text-neutral-900 focus:outline-none" />
            <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
            <span className="text-xs font-bold tabular-nums text-neutral-900">{dataBr(dias[dias.length - 1])}</span>
          </div>
        </div>
      </div>

      {erro && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</div>}

      <section className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6" aria-label="Indicadores">
        {CARTOES.map(({ rotulo, icone: Icone, fundo, cor, titulo }) => (
          <div key={rotulo} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${fundo}`}>
            <Icone className={`h-5 w-5 shrink-0 ${cor}`} aria-hidden="true" />
            <div className="min-w-0">
              <span className={`block text-[11px] font-semibold leading-tight ${titulo}`}>{rotulo}</span>
              <strong className={`mt-0.5 block text-sm font-black tabular-nums ${titulo}`}>{rotulo === ROTULO_DAS_ENTRADAS ? textoDoTotal : `R$ ${VAZIO}`}</strong>
            </div>
          </div>
        ))}
        <div className="flex items-center gap-2 rounded-xl bg-neutral-900 px-2.5 py-2 text-white">
          <CircleCheck className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] font-semibold leading-tight">Saldo Final</span>
            <strong className="mt-0.5 block text-sm font-black tabular-nums text-yellow-400">R$ {VAZIO}</strong>
          </div>
        </div>
      </section>

      <section className={painel}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className={tituloDoPainel}><CalendarDays className="h-4 w-4" aria-hidden="true" /> Linha do Tempo - Fluxo de Caixa</h2>
          <span className="text-[11px] text-neutral-400">{vendas?.atualizadoEm ? `Vendas = dinheiro que entrou dos pedidos · lido às ${new Date(vendas.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : erro ? '' : 'Lendo os recebimentos no Nomus…'}</span>
          <ul className="flex flex-wrap gap-2.5 text-[11px] text-neutral-600">
            {LEGENDA.map(([nome, cor]) => <li key={nome} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${cor}`} />{nome}</li>)}
          </ul>
        </div>
        <div className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full border-separate border-spacing-0 text-[11px]">
            <thead className="bg-neutral-900 text-white">
              <tr>
                <th rowSpan={2} className={`${primeiraColuna} bg-neutral-900 py-1 font-bold`}>Descrição</th>
                {meses.map((m) => (
                  <th key={m.mes} colSpan={m.dias.length} className="border-b border-r border-white/20 py-1 text-left font-bold">
                    <span className="sticky left-36 px-2 text-yellow-400">{m.nome}</span>
                  </th>
                ))}
              </tr>
              <tr>
                {dias.map((d) => <th key={d} title={d === hoje ? 'Hoje' : undefined} className={`min-w-11 border-r border-white/20 px-1 py-1 font-bold tabular-nums ${d === hoje ? 'bg-yellow-400 text-black' : ''}`}>{diaMes(d)}</th>)}
              </tr>
            </thead>
            <tbody className="text-neutral-400">
              {LINHAS.map(({ rotulo, icone: Icone, cor }) => (
                <tr key={rotulo}>
                  <th scope="row" className={`${primeiraColuna} border-b bg-white py-1 font-bold text-neutral-800`}><span className="flex items-center gap-1.5"><Icone className={`h-3.5 w-3.5 shrink-0 ${cor}`} aria-hidden="true" />{rotulo}</span></th>
                  {dias.map((d) => {
                    const { texto, dica } = rotulo === 'Vendas' ? celulaDeVendas(d) : { texto: VAZIO, dica: undefined };
                    return <td key={d} title={dica} className={`whitespace-nowrap border-b border-r border-neutral-200 px-1 py-1 text-center tabular-nums ${dica && texto !== '0' ? 'font-bold text-neutral-900' : ''}`}>{texto}</td>;
                  })}
                </tr>
              ))}
              <tr className="bg-yellow-100 font-black text-neutral-900">
                <th scope="row" className={`${primeiraColuna} bg-yellow-100 py-1.5`}><span className="flex items-center gap-1.5"><Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Saldo Final</span></th>
                {dias.map((d) => <td key={d} className="border-r border-neutral-200 px-1 py-1.5 text-center">{VAZIO}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-2 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section className={painel}>
          <div className="flex items-center justify-between gap-2">
            <h2 className={tituloDoPainel}><BarChart3 className="h-4 w-4" aria-hidden="true" /> Gráfico do Fluxo de Caixa</h2>
            <span className="flex items-center gap-1.5 text-[11px] text-neutral-600"><span className="h-2 w-2 rounded-full bg-neutral-900" />Saldo Final</span>
          </div>
          <GraficoVazio dias={quantidade} />
        </section>

        <section className={`${painel} flex flex-col`}>
          <h2 className={tituloDoPainel}><BarChart3 className="h-4 w-4" aria-hidden="true" /> Resumo do Período</h2>
          <dl className="mt-2 flex-1 space-y-1.5 text-xs">
            {RESUMO.map(({ rotulo, icone: Icone, cor }) => (
              <div key={rotulo} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-neutral-700"><Icone className={`h-3.5 w-3.5 shrink-0 ${cor}`} aria-hidden="true" />{rotulo}</dt>
                <dd className="font-black tabular-nums text-neutral-900">{rotulo === 'Entradas Totais' ? textoDoTotal : `R$ ${VAZIO}`}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-neutral-900 px-3 py-2 font-black">
            <span className="flex items-center gap-1.5 text-xs text-white"><Landmark className="h-4 w-4" aria-hidden="true" /> Saldo Final</span>
            <span className="text-sm tabular-nums text-yellow-400">R$ {VAZIO}</span>
          </div>
        </section>

        <section className={painel}>
          <h2 className={tituloDoPainel}><Lightbulb className="h-4 w-4 text-orange-500" aria-hidden="true" /> Insights</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">Os avisos sobre o período aparecem aqui quando a tela receber os dados.</p>
        </section>
      </div>
    </div>
  );
}

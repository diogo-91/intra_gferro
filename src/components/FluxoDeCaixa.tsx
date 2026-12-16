import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BarChart3, Calculator, CalendarDays, CircleCheck, Handshake, Landmark, Lightbulb, Package, ShoppingCart, TrendingUp, Wallet } from 'lucide-react';
import { agruparPorMes, calcularSaldos, diasDoPeriodo, lerValorEmReais, PERIODO_PADRAO, PERIODOS_EM_DIAS, type RespostaMateriaPrima, type RespostaRecebiveisDoFluxo, type RespostaSaldoDoFluxo, type RespostaVendasDoFluxo } from '../fluxoDeCaixa';

// Fluxo de Caixa (Dashboard Financeiro). Saldo final de cada dia = saldo inicial + vendas + recebíveis − matéria prima −
// custos, e ele é o saldo inicial do dia seguinte. O saldo do dia 1 é digitado na tela. Matéria prima é o CMV do Nomus:
// o pago na aba "Fluxo de Caixa" e o a pagar na "Programado". Custos ainda não têm fonte: mostram "—" e contam zero. Cartões, resumo e gráfico seguem a aba:
// - "Fluxo de Caixa": só o que já aconteceu. Recebíveis = o "recebido na entrega" da tela Entregas; vendas = o resto do
//   dinheiro que entrou dos pedidos (não o valor do pedido);
// - "Programado": recebíveis = o "a receber" de cada dia da Programação de produção; vendas ainda sem regra.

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

/** As duas visões da linha do tempo: a mesma tabela, cada uma com as suas regras. */
const ABAS = [['caixa', 'Fluxo de Caixa'], ['programado', 'Programado']] as const;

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

/** "às 13:36", ou com o dia quando a leitura guardada é de outro dia. */
const quando = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toDateString() === new Date().toDateString() ? '' : `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} `;
  return `${dia}às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const curto = (v: number) => v.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** Linha do saldo final dia a dia; `saldos` é null enquanto não dá para calcular. */
function GraficoDoSaldo({ dias, saldos }: { dias: string[]; saldos: number[] | null }) {
  const total = dias.length;
  const marcas = [1, ...[1, 2, 3, 4, 5].map((i) => Math.round((total * i) / 5))];
  const menor = Math.min(0, ...(saldos ?? []));
  const maior = Math.max(0, ...(saldos ?? []));
  const faixa = maior - menor || 1;
  const x = (dia: number) => 62 + ((dia - 1) / (total - 1)) * 600;
  const y = (v: number) => 160 - ((v - menor) / faixa) * 140;
  const pontos = saldos?.map((v, i) => `${x(i + 1)},${y(v)}`).join(' ');
  const ultimo = saldos?.[total - 1];
  return (
    <svg viewBox="0 0 720 200" className="mt-2 h-36 w-full" role="img" aria-label={`Gráfico do saldo final em ${total} dias`}>
      {[0, 1, 2, 3].map((i) => {
        const v = menor + (faixa * i) / 3;
        return (
          <g key={i}>
            <line x1="62" x2="662" y1={y(v)} y2={y(v)} stroke="#e5e5e5" />
            {saldos && <text x="56" y={y(v) + 4} textAnchor="end" fontSize="11" fill="#525252">{curto(v)}</text>}
          </g>
        );
      })}
      {marcas.map((dia) => (
        <g key={dia}>
          <line x1={x(dia)} x2={x(dia)} y1="20" y2="160" stroke="#f5f5f5" />
          <text x={x(dia)} y="183" textAnchor="middle" fontSize="11" fill="#525252">Dia {dia}</text>
        </g>
      ))}
      {saldos && pontos ? (
        <>
          <polygon points={`${x(1)},${y(0)} ${pontos} ${x(total)},${y(0)}`} fill="#facc15" opacity="0.25" />
          <polyline points={pontos} fill="none" stroke="#171717" strokeWidth="2" strokeLinejoin="round" />
          {marcas.map((dia) => <circle key={dia} cx={x(dia)} cy={y(saldos[dia - 1])} r="4" fill="#facc15" stroke="#171717" strokeWidth="1.5"><title>{`${dataBr(dias[dia - 1])}: ${reais(saldos[dia - 1])}`}</title></circle>)}
          <text x="716" y={Math.max(12, y(ultimo!) - 10)} textAnchor="end" fontSize="12" fontWeight="700" fill="#171717">{reais(ultimo!)}</text>
        </>
      ) : <text x="362" y="94" textAnchor="middle" fontSize="13" fill="#a3a3a3">Calculando…</text>}
    </svg>
  );
}

/**
 * Lê uma rota do fluxo enquanto `ligado`: volta em 4 s se o servidor ainda está lendo, senão a cada 5 minutos. Trocar de
 * rota descarta o que foi lido; desligar (mudar de aba) não.
 */
function useLeitura<T extends { carregando?: boolean; atualizando?: boolean }>(url: string, ligado = true, recarga = 0): { dados: T | null; erro: string } {
  const [lido, setLido] = useState<{ url: string; dados: T | null; erro: string }>({ url, dados: null, erro: '' });
  useEffect(() => {
    if (!ligado) return;
    let ativo = true;
    let espera: ReturnType<typeof setTimeout>;
    const buscar = async () => {
      try {
        const resposta = await fetch(url);
        const corpo = await resposta.json().catch(() => null);
        if (!resposta.ok || !corpo) throw new Error(corpo?.error || `Não foi possível carregar (o servidor respondeu ${resposta.status}).`);
        if (!ativo) return;
        setLido({ url, dados: corpo, erro: '' });
        espera = setTimeout(buscar, corpo.carregando || corpo.atualizando ? 4_000 : 5 * 60_000);
      } catch (e: any) {
        if (!ativo) return;
        setLido((antes) => ({ url, dados: antes.url === url ? antes.dados : null, erro: e.message }));
        espera = setTimeout(buscar, 60_000);
      }
    };
    void buscar();
    return () => { ativo = false; clearTimeout(espera); };
  }, [url, ligado, recarga]);
  return lido.url === url ? lido : { dados: null, erro: '' };
}

export function FluxoDeCaixa() {
  const [quantidade, setQuantidade] = useState<number>(PERIODO_PADRAO);
  // O dia 1 do período é hoje.
  const [inicio, setInicio] = useState(hojeAqui);
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>('caixa');
  // Lista para marcar conta paga sem baixa no Nomus; `recarga` relê depois de marcar ou desfazer.
  const [lancando, setLancando] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [erroDaMarca, setErroDaMarca] = useState('');
  const { dados: mpPaga, erro: erroDaMpPaga } = useLeitura<RespostaMateriaPrima>(`/api/financeiro/fluxo-caixa/materia-prima?inicio=${inicio}`, aba === 'caixa', recarga);
  const { dados: mpAPagar, erro: erroDaMpAPagar } = useLeitura<RespostaMateriaPrima>('/api/financeiro/fluxo-caixa/materia-prima-a-pagar', aba === 'programado' || lancando, recarga);
  const [saldo, setSaldo] = useState<(RespostaSaldoDoFluxo & { data: string }) | null>(null);
  const [erroDoSaldo, setErroDoSaldo] = useState('');
  const { dados: vendas, erro: erroDasVendas } = useLeitura<RespostaVendasDoFluxo>(`/api/financeiro/fluxo-caixa/vendas?inicio=${inicio}`);
  // A programação só é pedida quando a aba é aberta.
  const { dados: recebiveis, erro: erroDosRecebiveis } = useLeitura<RespostaRecebiveisDoFluxo>('/api/financeiro/fluxo-caixa/recebiveis', aba === 'programado');
  const hoje = hojeAqui();
  const dias = useMemo(() => diasDoPeriodo(inicio, quantidade), [inicio, quantidade]);
  const meses = useMemo(() => agruparPorMes(dias), [dias]);

  const pedirSaldo = async (data: string, opcoes?: RequestInit) => {
    const resposta = await fetch(opcoes ? '/api/financeiro/fluxo-caixa/saldo' : `/api/financeiro/fluxo-caixa/saldo?data=${data}`, opcoes);
    const corpo = await resposta.json().catch(() => null);
    if (!resposta.ok || !corpo) throw new Error(corpo?.error || `Saldo inicial: o servidor respondeu ${resposta.status}.`);
    return { ...(corpo as RespostaSaldoDoFluxo), data };
  };
  useEffect(() => {
    let ativo = true;
    setSaldo(null);
    setErroDoSaldo('');
    pedirSaldo(inicio).then((lido) => { if (ativo) setSaldo(lido); }).catch((e) => { if (ativo) setErroDoSaldo(e.message); });
    return () => { ativo = false; };
  }, [inicio]);

  const marcarPaga = async (id: string, dia: string | null) => {
    try {
      const resposta = await fetch('/api/financeiro/fluxo-caixa/materia-prima-sem-baixa', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, dia }) });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || `O servidor respondeu ${resposta.status}.`);
      setErroDaMarca('');
      setRecarga((n) => n + 1);
    } catch (e: any) {
      setErroDaMarca(e.message);
    }
  };

  const textoDoSaldo = saldo?.valor == null ? '' : saldo.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  /** Grava o que foi digitado no cartão "Saldo Inicial"; vazio apaga. */
  const salvarSaldo = async (campo: HTMLInputElement) => {
    const valor = lerValorEmReais(campo.value);
    if (!saldo || valor === saldo.valor) { campo.value = textoDoSaldo; return; }
    if (Number.isNaN(valor)) { setErroDoSaldo('Saldo inicial: digite como 1.234,56.'); return; }
    try {
      setSaldo(await pedirSaldo(saldo.data, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: saldo.data, valor }) }));
      setErroDoSaldo('');
    } catch (e: any) {
      setErroDoSaldo(e.message);
    }
  };

  const lido = !!vendas && !vendas.carregando;
  // Só o que entrou até hoje e cabe no período escolhido.
  const totalVendas = dias.reduce((soma, d) => soma + (vendas?.porDia[d]?.valor ?? 0), 0);
  const textoDoTotal = lido ? reais(totalVendas) : erroDasVendas ? `R$ ${VAZIO}` : 'lendo…';
  const totalNaEntrega = dias.reduce((soma, d) => soma + (vendas?.naEntrega?.[d]?.valor ?? 0), 0);
  const celulaDeVendas = (dia: string) => {
    if (dia > hoje) return { texto: VAZIO, dica: undefined };
    if (!lido) return { texto: erroDasVendas ? VAZIO : '…', dica: undefined };
    const doDia = vendas.porDia[dia];
    if (!doDia) return { texto: '0', dica: `${dataBr(dia)}: nada entrou` };
    return { texto: semCentavos(doDia.valor), dica: `${dataBr(dia)}: ${reais(doDia.valor)} de ${doDia.pedidos} ${doDia.pedidos === 1 ? 'pedido' : 'pedidos'}` };
  };

  const programado = aba === 'programado';
  const mp = programado ? mpAPagar : mpPaga;
  const erroDaMp = programado ? erroDaMpAPagar : erroDaMpPaga;
  const lidaAMp = !!mp && !mp.carregando;
  // Só calcula com o saldo do dia 1 e os valores da aba lidos: antes disso o número sairia errado.
  const saldos = useMemo(() => {
    if (!saldo || !lidaAMp || (programado ? !recebiveis : !lido)) return null;
    return calcularSaldos(saldo.valor ?? 0, dias.map((d) => ({
      vendas: programado ? 0 : vendas?.porDia[d]?.valor ?? 0,
      recebiveis: (programado ? recebiveis?.porDia[d]?.valor : vendas?.naEntrega?.[d]?.valor) ?? 0,
      materiaPrima: mp.porDia[d]?.valor ?? 0,
      custos: 0,
    })));
  }, [programado, lido, lidaAMp, mp, vendas, recebiveis, saldo, dias]);
  const semConta = (programado ? erroDosRecebiveis : erroDasVendas) || erroDaMp || erroDoSaldo ? VAZIO : '…';
  const textoDoSaldoFinal = saldos ? reais(saldos[saldos.length - 1].final) : semConta === VAZIO ? `R$ ${VAZIO}` : 'lendo…';
  const celulaDeSaldo = (i: number, qual: 'inicial' | 'final') =>
    saldos ? { texto: semCentavos(saldos[i][qual]), dica: `${dataBr(dias[i])}: ${reais(saldos[i][qual])}`, negativo: saldos[i][qual] < 0 } : { texto: semConta, dica: undefined, negativo: false };

  const semRegra = { texto: VAZIO, dica: undefined, negativo: false };
  const celulaDeRecebiveis = (dia: string) => {
    if (!recebiveis) return { ...semRegra, texto: erroDosRecebiveis ? VAZIO : '…' };
    if (!recebiveis.de || !recebiveis.ate || dia < recebiveis.de || dia > recebiveis.ate) return semRegra;
    const doDia = recebiveis.porDia[dia];
    if (!doDia) return { ...semRegra, texto: '0', dica: `${dataBr(dia)}: nada a receber na programação` };
    return { ...semRegra, texto: semCentavos(doDia.valor), dica: `${dataBr(dia)}: ${reais(doDia.valor)} de ${doDia.pedidos} ${doDia.pedidos === 1 ? 'pedido programado' : 'pedidos programados'}` };
  };
  const totalProgramado = dias.reduce((soma, d) => soma + (recebiveis?.porDia[d]?.valor ?? 0), 0);
  const celulaDaEntrega = (dia: string) => {
    if (dia > hoje) return semRegra;
    if (!lido) return { ...semRegra, texto: erroDasVendas ? VAZIO : '…' };
    const doDia = vendas.naEntrega?.[dia];
    if (!doDia) return { ...semRegra, texto: '0', dica: `${dataBr(dia)}: nada recebido na entrega` };
    return { ...semRegra, texto: semCentavos(doDia.valor), dica: `${dataBr(dia)}: ${reais(doDia.valor)} recebidos na entrega de ${doDia.pedidos} ${doDia.pedidos === 1 ? 'pedido' : 'pedidos'}` };
  };
  const textoDosRecebiveis = programado
    ? recebiveis ? reais(totalProgramado) : erroDosRecebiveis ? `R$ ${VAZIO}` : 'lendo…'
    : lido ? reais(totalNaEntrega) : erroDasVendas ? `R$ ${VAZIO}` : 'lendo…';
  const textoDasEntradas = programado ? `R$ ${VAZIO}` : textoDoTotal;
  const totalDaMp = dias.reduce((soma, d) => soma + (mp?.porDia[d]?.valor ?? 0), 0);
  const textoDaMp = lidaAMp ? reais(totalDaMp) : erroDaMp ? `R$ ${VAZIO}` : 'lendo…';
  // O pago só existe até hoje; o a pagar, de hoje em diante.
  const celulaDaMp = (dia: string) => {
    if (programado ? dia < hoje : dia > hoje) return semRegra;
    if (!lidaAMp) return { ...semRegra, texto: erroDaMp ? VAZIO : '…' };
    const doDia = mp.porDia[dia];
    const situacao = programado ? 'a pagar' : 'pagos';
    if (!doDia) return { ...semRegra, texto: '0', dica: `${dataBr(dia)}: nada ${programado ? 'a pagar' : 'pago'} de matéria prima` };
    return { ...semRegra, texto: semCentavos(doDia.valor), dica: `${dataBr(dia)}: ${reais(doDia.valor)} ${situacao} em ${doDia.contas} ${doDia.contas === 1 ? 'lançamento' : 'lançamentos'} de CMV` };
  };
  const celulaDaLinha = (rotulo: string, dia: string, i: number) => {
    if (rotulo === 'Matéria Prima (Boleto)') return celulaDaMp(dia);
    if (rotulo === 'Saldo Inicial') return celulaDeSaldo(i, 'inicial');
    if (rotulo === 'Vendas' && !programado) return { ...celulaDeVendas(dia), negativo: false };
    if (rotulo === 'Recebíveis') return programado ? celulaDeRecebiveis(dia) : celulaDaEntrega(dia);
    return semRegra;
  };
  const notaDoProgramado = recebiveis?.ate
    ? `Recebíveis = a receber da Programação PCP · programado até ${diaMes(recebiveis.ate)}${recebiveis.atualizadoEm ? ` · lido ${quando(recebiveis.atualizadoEm)}` : ''}`
    : recebiveis ? 'Não há produção programada' : erroDosRecebiveis ? '' : 'Lendo a programação…';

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

      {[erroDasVendas, erroDoSaldo, erroDaMp, erroDaMarca, programado ? erroDosRecebiveis : ''].filter(Boolean).map((m) => <div key={m} role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{m}</div>)}

      <section className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6" aria-label="Indicadores">
        {CARTOES.map(({ rotulo, icone: Icone, fundo, cor, titulo }) => (
          <div key={rotulo} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${fundo}`}>
            <Icone className={`h-5 w-5 shrink-0 ${cor}`} aria-hidden="true" />
            <div className="min-w-0">
              <span className={`block text-[11px] font-semibold leading-tight ${titulo}`}>{rotulo}</span>
              {rotulo === 'Saldo Inicial' ? (
                <>
                  <label className={`mt-0.5 flex items-center gap-1 text-sm font-black ${titulo}`}>
                    R$
                    <input key={`${saldo?.data}|${saldo?.valor}`} defaultValue={textoDoSaldo} disabled={!saldo} inputMode="decimal" placeholder="digite" aria-label={`Saldo no começo do dia ${dataBr(inicio)}`}
                      onBlur={(e) => void salvarSaldo(e.target)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      className="w-full min-w-0 rounded border border-yellow-300 bg-white px-1 text-sm font-black tabular-nums focus:border-neutral-900 focus:outline-none disabled:opacity-60" />
                  </label>
                  {saldo && saldo.valor === null && <span className="block text-[10px] leading-tight text-neutral-500">{saldo.ultimo ? `em ${diaMes(saldo.ultimo.data)} era ${reais(saldo.ultimo.valor)}` : `saldo de ${diaMes(inicio)}; vazio conta zero`}</span>}
                </>
              ) : (
                <strong className={`mt-0.5 block text-sm font-black tabular-nums ${titulo}`}>{rotulo === ROTULO_DAS_ENTRADAS ? textoDasEntradas : rotulo === 'Total Recebíveis' ? textoDosRecebiveis : rotulo === 'Matéria Prima (Boleto)' ? textoDaMp : `R$ ${VAZIO}`}</strong>
              )}
            </div>
          </div>
        ))}
        <div className="flex items-center gap-2 rounded-xl bg-neutral-900 px-2.5 py-2 text-white">
          <CircleCheck className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] font-semibold leading-tight">Saldo Final</span>
            <strong className="mt-0.5 block text-sm font-black tabular-nums text-yellow-400">{textoDoSaldoFinal}</strong>
          </div>
        </div>
      </section>

      <section className={painel}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={tituloDoPainel}><CalendarDays className="h-4 w-4" aria-hidden="true" /> Linha do Tempo</h2>
            <div role="tablist" aria-label="Visão da linha do tempo" className="flex gap-1 rounded-lg border border-neutral-200 p-0.5">
              {ABAS.map(([id, nome]) => (
                <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${aba === id ? 'bg-neutral-900 text-yellow-400' : 'text-neutral-600 hover:bg-yellow-50'}`}>{nome}</button>
              ))}
            </div>
          </div>
          <span className="text-[11px] text-neutral-400">{programado ? notaDoProgramado : vendas?.atualizadoEm ? `Recebíveis = recebido na entrega · Vendas = o resto que entrou dos pedidos${vendas.semEntregas ? ' · lendo as entregas…' : ''} · lido ${quando(vendas.atualizadoEm)}` : erroDasVendas ? '' : 'Lendo os recebimentos no Nomus…'}</span>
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
                  {dias.map((d, i) => {
                    const { texto, dica, negativo } = celulaDaLinha(rotulo, d, i);
                    return <td key={d} title={dica} className={`whitespace-nowrap border-b border-r border-neutral-200 px-1 py-1 text-center tabular-nums ${negativo ? 'font-bold text-red-600' : dica && texto !== '0' ? 'font-bold text-neutral-900' : ''}`}>{texto}</td>;
                  })}
                </tr>
              ))}
              <tr className="bg-yellow-100 font-black text-neutral-900">
                <th scope="row" className={`${primeiraColuna} bg-yellow-100 py-1.5`}><span className="flex items-center gap-1.5"><Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Saldo Final</span></th>
                {dias.map((d, i) => {
                  const { texto, dica, negativo } = celulaDeSaldo(i, 'final');
                  return <td key={d} title={dica} className={`whitespace-nowrap border-r border-neutral-200 px-1 py-1.5 text-center tabular-nums ${negativo ? 'text-red-600' : ''}`}>{texto}</td>;
                })}
              </tr>
            </tbody>
          </table>
        </div>
        {!programado && (
          <div className="mt-2 space-y-1 text-[11px] text-neutral-700">
            <button type="button" aria-expanded={lancando} onClick={() => setLancando(!lancando)} className="rounded-md border border-neutral-300 px-2 py-1 font-bold text-neutral-800 hover:bg-yellow-50">
              {lancando ? 'Fechar a lista' : 'Matéria prima paga sem baixa'}
            </button>
            {(mpPaga?.semBaixa ?? []).map((c) => (
              <p key={c.id} className="flex flex-wrap items-center gap-2">
                <span>Paga em {diaMes(c.pagaEm)}, sem baixa no Nomus: <b>{c.fornecedor}</b> · {reais(c.valor)} (vence {diaMes(c.dia)})</span>
                <button type="button" onClick={() => void marcarPaga(c.id, null)} className="font-bold text-red-600 underline">Desfazer</button>
              </p>
            ))}
            {lancando && (!mpAPagar?.contas
              ? <p className="text-neutral-500">{erroDaMpAPagar ? '' : 'Lendo as contas em aberto no Nomus…'}</p>
              : (
                <ul className="max-h-48 divide-y divide-neutral-100 overflow-y-auto rounded-lg border border-neutral-200">
                  {mpAPagar.contas.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 px-2 py-1">
                      <span className="min-w-0 truncate"><b className="tabular-nums">{dataBr(c.dia)}</b> · {c.fornecedor} · <b className="tabular-nums">{reais(c.valor)}</b></span>
                      <button type="button" onClick={() => void marcarPaga(c.id, hoje)} className="shrink-0 rounded-md bg-neutral-900 px-2 py-0.5 font-bold text-yellow-400">Pago hoje</button>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        )}
      </section>

      <div className="grid gap-2 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section className={painel}>
          <div className="flex items-center justify-between gap-2">
            <h2 className={tituloDoPainel}><BarChart3 className="h-4 w-4" aria-hidden="true" /> Gráfico do Fluxo de Caixa</h2>
            <span className="flex items-center gap-1.5 text-[11px] text-neutral-600"><span className="h-2 w-2 rounded-full bg-neutral-900" />Saldo Final</span>
          </div>
          <GraficoDoSaldo dias={dias} saldos={saldos?.map((s) => s.final) ?? null} />
        </section>

        <section className={`${painel} flex flex-col`}>
          <h2 className={tituloDoPainel}><BarChart3 className="h-4 w-4" aria-hidden="true" /> Resumo do Período</h2>
          <dl className="mt-2 flex-1 space-y-1.5 text-xs">
            {RESUMO.map(({ rotulo, icone: Icone, cor }) => (
              <div key={rotulo} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-neutral-700"><Icone className={`h-3.5 w-3.5 shrink-0 ${cor}`} aria-hidden="true" />{rotulo}</dt>
                <dd className="font-black tabular-nums text-neutral-900">{rotulo === 'Entradas Totais' ? textoDasEntradas : rotulo === 'Recebíveis' ? textoDosRecebiveis : rotulo === 'Matéria Prima' ? textoDaMp : `R$ ${VAZIO}`}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-neutral-900 px-3 py-2 font-black">
            <span className="flex items-center gap-1.5 text-xs text-white"><Landmark className="h-4 w-4" aria-hidden="true" /> Saldo Final</span>
            <span className="text-sm tabular-nums text-yellow-400">{textoDoSaldoFinal}</span>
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

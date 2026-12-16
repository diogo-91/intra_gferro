// Dashboard > Financeiro > Fluxo de Caixa: o calendário do período (os valores ainda não são calculados).

export const PERIODOS_EM_DIAS = [30, 60, 100] as const;
export const PERIODO_PADRAO = 100;

const NOMES_DOS_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Datas AAAA-MM-DD seguidas, a partir de `inicio`. A conta é em UTC para não pular dia no horário de verão. */
export function diasDoPeriodo(inicio: string, quantidade: number): string[] {
  const data = new Date(`${inicio}T00:00:00Z`);
  return Array.from({ length: quantidade }, () => {
    const dia = data.toISOString().slice(0, 10);
    data.setUTCDate(data.getUTCDate() + 1);
    return dia;
  });
}

/** Junta os dias por mês, para o cabeçalho de duas linhas da linha do tempo. */
export function agruparPorMes(dias: string[]): { mes: string; nome: string; dias: string[] }[] {
  const grupos: { mes: string; nome: string; dias: string[] }[] = [];
  for (const dia of dias) {
    const mes = dia.slice(0, 7);
    let grupo = grupos[grupos.length - 1];
    if (!grupo || grupo.mes !== mes) {
      grupo = { mes, nome: `${NOMES_DOS_MESES[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}`, dias: [] };
      grupos.push(grupo);
    }
    grupo.dias.push(dia);
  }
  return grupos;
}

/** Um dinheiro que entrou de um pedido de venda (um recebimento lançado no Nomus). */
export interface EntradaDePedido { dia: string; numero: number; valor: number }

/** O que entrou num dia: a soma em R$ e de quantos pedidos veio. */
export interface VendasDoDia { valor: number; pedidos: number }

export function somarEntradasPorDia(entradas: EntradaDePedido[]): Record<string, VendasDoDia> {
  const dias = new Map<string, { centavos: number; numeros: Set<number> }>();
  for (const { dia, numero, valor } of entradas) {
    let soma = dias.get(dia);
    if (!soma) dias.set(dia, soma = { centavos: 0, numeros: new Set() });
    soma.centavos += Math.round(valor * 100);
    soma.numeros.add(numero);
  }
  return Object.fromEntries([...dias].map(([dia, s]) => [dia, { valor: s.centavos / 100, pedidos: s.numeros.size }]));
}

export interface RespostaVendasDoFluxo {
  /** O que entrou dos pedidos fora o recebido na entrega. */
  porDia: Record<string, VendasDoDia>;
  /** O recebido na entrega (tela Entregas), no dia em que o dinheiro entrou. */
  naEntrega: Record<string, VendasDoDia>;
  /** As entregas ainda não foram lidas: por enquanto tudo aparece em `porDia`. */
  semEntregas?: boolean;
  /** null enquanto a primeira leitura no Nomus não terminou. */
  atualizadoEm: string | null;
  carregando?: boolean;
  /** Os números são os guardados e uma leitura nova está em andamento. */
  atualizando?: boolean;
}

export interface RespostaRecebiveisDoFluxo {
  /** O "a receber" de cada dia da Programação de produção, como está hoje: valor e quantos pedidos. */
  porDia: Record<string, VendasDoDia>;
  /** Primeiro e último dia com programação; fora disso não há o que mostrar. */
  de: string | null;
  ate: string | null;
  /** Quando o servidor leu a programação, e se está lendo de novo agora. */
  atualizadoEm?: string;
  atualizando?: boolean;
}

/** Os mesmos números dos cartões da Programação diária: o "a receber" no dia da produção. */
export function recebiveisDaProgramacao(programados: { dia: string; aReceber: number; pedidos: { aReceberNoDia: number }[] }[]): RespostaRecebiveisDoFluxo {
  const porDia: Record<string, VendasDoDia> = {};
  for (const { dia, aReceber, pedidos } of programados) {
    if (aReceber > 0) porDia[dia] = { valor: aReceber, pedidos: pedidos.filter((p) => p.aReceberNoDia > 0).length };
  }
  const datas = programados.map((d) => d.dia).sort();
  return { porDia, de: datas[0] ?? null, ate: datas[datas.length - 1] ?? null };
}

/** O "recebido na entrega" de um pedido, como na tela Entregas: o dia é o da entrega. */
export interface RecebidoNaEntrega { dia: string; numero: number; valor: number }

/**
 * Divide o dinheiro que entrou dos pedidos em duas partes que nunca somam o mesmo real duas vezes: o que foi recebido na
 * entrega (linha Recebíveis) e o resto (linha Vendas). Cada parte fica no dia em que o dinheiro entrou; o que a tela
 * Entregas aponta como recebido na entrega é tirado, de preferência, do que entrou no dia da entrega, depois do que
 * entrou depois e por último do que entrou antes.
 */
export function separarRecebidoNaEntrega(entradas: EntradaDePedido[], entregas: RecebidoNaEntrega[]): { vendas: EntradaDePedido[]; naEntrega: EntradaDePedido[] } {
  // Pedido entregue em duas viagens aparece duas vezes: vale uma, a de maior valor (empate, a primeira).
  const porPedido = new Map<number, RecebidoNaEntrega>();
  for (const e of [...entregas].sort((a, b) => a.dia.localeCompare(b.dia))) {
    if (e.valor > (porPedido.get(e.numero)?.valor ?? 0)) porPedido.set(e.numero, e);
  }
  const centavos = entradas.map((e) => Math.round(e.valor * 100));
  const naEntrega: EntradaDePedido[] = [];
  for (const { numero, dia, valor } of porPedido.values()) {
    const ordem = (i: number) => (entradas[i].dia === dia ? `0` : entradas[i].dia > dia ? `1${entradas[i].dia}` : `2`);
    let falta = Math.round(valor * 100);
    for (const i of entradas.map((_, i) => i).filter((i) => entradas[i].numero === numero).sort((a, b) => ordem(a).localeCompare(ordem(b)) || entradas[b].dia.localeCompare(entradas[a].dia))) {
      const parte = Math.min(falta, centavos[i]);
      if (parte <= 0) continue;
      falta -= parte;
      centavos[i] -= parte;
      naEntrega.push({ dia: entradas[i].dia, numero, valor: parte / 100 });
    }
  }
  return { vendas: entradas.flatMap((e, i) => (centavos[i] > 0 ? [{ ...e, valor: centavos[i] / 100 }] : [])), naEntrega };
}

/** Conta de matéria prima em aberto no Nomus. */
export interface ContaDeMateriaPrima { id: string; fornecedor: string; dia: string; valor: number }

/** Conta paga que ainda não teve baixa no Nomus, marcada na tela: `pagaEm` é o dia do pagamento. */
export interface PagaSemBaixa extends ContaDeMateriaPrima { pagaEm: string }

export interface RespostaMateriaPrima {
  /** No pago: as marcadas na tela que entram no período. */
  semBaixa?: PagaSemBaixa[];
  /** No a pagar: as contas em aberto, para escolher qual já foi paga. */
  contas?: ContaDeMateriaPrima[];
  /** Matéria prima (CMV) por dia: valor e quantos lançamentos. */
  porDia: Record<string, { valor: number; contas: number }>;
  atualizadoEm: string | null;
  carregando?: boolean;
  atualizando?: boolean;
}

export function somarPorDia(lancamentos: { dia: string; valor: number }[]): RespostaMateriaPrima['porDia'] {
  const dias = new Map<string, { centavos: number; contas: number }>();
  for (const { dia, valor } of lancamentos) {
    let soma = dias.get(dia);
    if (!soma) dias.set(dia, soma = { centavos: 0, contas: 0 });
    soma.centavos += Math.round(valor * 100);
    soma.contas += 1;
  }
  return Object.fromEntries([...dias].map(([dia, s]) => [dia, { valor: s.centavos / 100, contas: s.contas }]));
}

/** O que entra e o que sai num dia. Matéria prima e custos vêm positivos: a conta é que os tira. */
export interface MovimentoDoDia { vendas: number; recebiveis: number; materiaPrima: number; custos: number }

/**
 * Saldo final = saldo inicial + vendas + recebíveis − matéria prima − custos, dia a dia: o saldo final de um dia é o
 * saldo inicial do seguinte. A conta é em centavos para não sobrar resto de arredondamento.
 */
export function calcularSaldos(saldoInicial: number, movimentos: MovimentoDoDia[]): { inicial: number; final: number }[] {
  const centavos = (v: number) => Math.round(v * 100);
  let saldo = centavos(saldoInicial);
  return movimentos.map((m) => {
    const inicial = saldo;
    saldo += centavos(m.vendas) + centavos(m.recebiveis) - centavos(m.materiaPrima) - centavos(m.custos);
    return { inicial: inicial / 100, final: saldo / 100 };
  });
}

/** "R$ 1.234,56" digitado na tela: número; vazio = null; o que não der para entender = NaN. */
export function lerValorEmReais(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '');
  if (!limpo) return null;
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return NaN;
  return Number(limpo.replace(/\./g, '').replace(',', '.'));
}

/** Saldo do começo do dia, informado na tela. */
export interface RespostaSaldoDoFluxo {
  /** null: ninguém informou o saldo deste dia. */
  valor: number | null;
  /** O informado mais recente antes deste dia, para lembrar quem abre a tela. */
  ultimo: { data: string; valor: number } | null;
}

// Dashboard > Financeiro > Cancelados: as contas dos pedidos cancelados, iguais na tela e nos testes.
//
//  - Comissão: a mesma regra da tela Comissões (% do valor recebido + comissão de frete por faixa).
//  - Saldo negativo: só a diferença entre o valor das parcelas e o que entrou (parcela de R$ 500 com R$ 430 recebidos = R$ 70)
//    + a comissão. O que nunca foi lançado em parcela não conta.
//  - O período é o mês atual e os dois anteriores, pela data de emissão do pedido (como nas Comissões): o Nomus não
//    guarda quando o pedido foi cancelado.

import { TAXAS_ESPECIAIS, TAXA_COMISSAO_PADRAO, comissaoDoFrete } from './comissoesFabrica';

/** De onde veio a data de cancelamento: digitada na tela, registro do PCP ou o dia em que a intranet viu o cancelamento. */
export type OrigemData = 'informada' | 'pcp' | 'intranet';

export interface PedidoCancelado {
  numero: number;
  codigo: string; // "PD 02338"
  dataEmissao: string; // aaaa-mm-dd
  dataCancelamento: string | null;
  origemData: OrigemData | null;
  /** Nome do cliente; falta no retrato guardado antes de a tela mostrar o cliente. */
  cliente?: string;
  vendedor: string;
  valorTotal: number;
  valorRecebido: number;
  valorFrete: number;
  /** O que as parcelas deixaram de receber. Falta no retrato guardado antes desta regra: vale valor do pedido − recebido. */
  diferenca?: number;
  /** Quanto foi cadastrado nos recebíveis (parcelas). Falta no retrato antigo: vale o valor do pedido. */
  valorCadastrado?: number;
}

export interface LinhaCancelada extends PedidoCancelado {
  comissao: number;
  /** Positivo: quanto ficou negativo (a tela mostra com sinal de menos). */
  saldoNegativo: number;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** ["2026-10", "2026-11", "2026-12"]: os dois meses anteriores e o atual. */
export function mesesDoPeriodo(hoje: string): string[] {
  const [ano, mes] = hoje.split('-').map(Number);
  return [2, 1, 0].map((atras) => new Date(Date.UTC(ano, mes - 1 - atras, 1)).toISOString().slice(0, 7));
}

export function calcularCancelados(pedidos: PedidoCancelado[]): LinhaCancelada[] {
  return pedidos
    .map((p): LinhaCancelada => {
      const comissao = centavos(p.valorRecebido * (TAXAS_ESPECIAIS[p.vendedor] ?? TAXA_COMISSAO_PADRAO) + comissaoDoFrete(p.valorFrete));
      return { ...p, comissao, saldoNegativo: centavos((p.diferenca ?? Math.max(0, p.valorTotal - p.valorRecebido)) + comissao) };
    })
    .sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao) || b.numero - a.numero);
}

export function somarCancelados(linhas: LinhaCancelada[]) {
  const soma = (f: (l: LinhaCancelada) => number) => centavos(linhas.reduce((s, l) => s + f(l), 0));
  return {
    pedidos: linhas.length,
    comRecebimento: linhas.filter((l) => l.valorRecebido > 0).length,
    valorTotal: soma((l) => l.valorTotal),
    valorCadastrado: soma((l) => l.valorCadastrado ?? l.valorTotal),
    valorRecebido: soma((l) => l.valorRecebido),
    comissao: soma((l) => l.comissao),
    saldoNegativo: soma((l) => l.saldoNegativo),
  };
}

/** Totais de cada vendedor, do maior saldo negativo para o menor. */
export function cancelamentosPorVendedor(linhas: LinhaCancelada[]) {
  const grupos = new Map<string, LinhaCancelada[]>();
  for (const l of linhas) grupos.set(l.vendedor, [...(grupos.get(l.vendedor) ?? []), l]);
  return [...grupos].map(([vendedor, lista]) => ({ vendedor, ...somarCancelados(lista) })).sort((a, b) => b.saldoNegativo - a.saldoNegativo);
}

// Dashboard > Financeiro > Cancelados: as contas dos pedidos cancelados, iguais na tela e nos testes.
//
//  - Comissão: a mesma regra da tela Comissões (% do valor recebido + comissão de frete por faixa).
//  - Saldo negativo: só a diferença entre o que o cliente pagou e o que foi cadastrado nos recebíveis (pagou R$ 500, cadastrado
//    R$ 430 = R$ 70) + a comissão. O cadastrado é informado na tela, pedido a pedido; sem ele não há diferença.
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
  /** Quanto foi cadastrado nos recebíveis: o informado na tela ou, sem ele, a soma das parcelas (retrato antigo: o valor do pedido). */
  valorCadastrado?: number;
  /** O valor cadastrado foi digitado na tela (só ele gera diferença no saldo negativo). */
  cadastradoInformado?: boolean;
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

/** Cancelado sem dinheiro nenhum: não entrou nada e não há nada cadastrado nos recebíveis. Some da tela. */
export const semValor = (p: PedidoCancelado) => p.valorRecebido < 1 && (p.valorCadastrado ?? p.valorTotal) < 1;

export function calcularCancelados(pedidos: PedidoCancelado[]): LinhaCancelada[] {
  return pedidos
    .map((p): LinhaCancelada => {
      const comissao = centavos(p.valorRecebido * (TAXAS_ESPECIAIS[p.vendedor] ?? TAXA_COMISSAO_PADRAO) + comissaoDoFrete(p.valorFrete));
      const diferenca = p.cadastradoInformado ? Math.max(0, p.valorRecebido - (p.valorCadastrado ?? 0)) : 0;
      return { ...p, comissao, saldoNegativo: centavos(diferenca + comissao) };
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

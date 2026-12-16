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
  porDia: Record<string, VendasDoDia>;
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

/** Uma conta a receber em aberto no Nomus: quanto falta e quando vence. */
export interface ContaEmAberto { dia: string; valor: number }

export interface RespostaContasDoFluxo {
  /** Em aberto por dia de vencimento, de hoje em diante. */
  porDia: Record<string, { valor: number; contas: number }>;
  atualizadoEm: string | null;
  carregando?: boolean;
  atualizando?: boolean;
}

/** Só de hoje em diante: do que já venceu e não entrou não se sabe o dia. */
export function somarContasPorVencimento(contas: ContaEmAberto[], hoje: string): RespostaContasDoFluxo['porDia'] {
  const dias = new Map<string, { centavos: number; contas: number }>();
  for (const { dia, valor } of contas) {
    if (dia < hoje) continue;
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

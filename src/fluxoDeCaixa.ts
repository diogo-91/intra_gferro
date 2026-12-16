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
}

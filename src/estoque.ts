// Dashboard > Estoque: tipos e contas do painel do almoxarifado (os dados vêm do app de Apontamento, ver estoque.ts).
// Sem dependências de servidor/navegador — usado pelos dois.

/** ZERADO e BAIXO pedem reposição; SEM_USO = item cadastrado que ainda não é estocado (sem movimento nem mínimo). */
export type SituacaoEstoque = 'ZERADO' | 'BAIXO' | 'OK' | 'SEM_USO';

export interface ItemEstoque {
  id: string;
  codigo: string; // etiqueta, ex.: "BOB-001"
  nome: string;
  categoria: string;
  unidade: string;
  prateleira: string;
  saldo: number;
  /** Ponto de pedido: o mínimo fixo do item ou o calculado pelo consumo das últimas 4 semanas. */
  pontoPedido: number | null;
  minimoOrigem: 'FIXO' | 'AUTOMATICO' | null;
  consumoDiario: number;
  diasRestantes: number | null;
  situacao: SituacaoEstoque;
  /** Quanto comprar para repor (0 quando não precisa). */
  comprar: number;
  /** Com saldo e sem movimento há mais de 90 dias. */
  parado: boolean;
  ultimoMovimento: string | null; // ISO
}

export interface MovimentoEstoque {
  id: string;
  tipo: string;
  rotulo: string;
  item: string;
  codigo: string | null;
  unidade: string;
  quantidade: number;
  delta: number;
  em: string; // ISO
  quem: string | null;
  semSaldo: boolean;
}

export interface PainelEstoque {
  atualizadoEm: string;
  dias: number;
  categorias: string[];
  itens: ItemEstoque[];
  alertas: { retiradasSemSaldo: Array<{ item: string; unidade: string; quantidade: number; em: string }> };
  movimentosPorDia: Array<{ dia: string; entradas: number; saidas: number; ajustes: number }>;
  ultimosMovimentos: MovimentoEstoque[];
}

export const abaixoDoMinimo = (i: ItemEstoque) => i.situacao === 'ZERADO' || i.situacao === 'BAIXO';
export const controlado = (i: ItemEstoque) => i.situacao !== 'SEM_USO';

export function formatarQtd(n: number): string {
  return Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

const PLURAIS: Record<string, string> = { bobina: 'bobinas', bloco: 'blocos', placa: 'placas', caixa: 'caixas', tubo: 'tubos', lata: 'latas', galão: 'galões', pacote: 'pacotes' };
/** "12 bobinas", "1 bobina", "3 un". */
export function comUnidade(n: number, unidade: string): string {
  return `${formatarQtd(n)} ${Math.abs(n) === 1 ? unidade : PLURAIS[unidade] ?? unidade}`;
}

export interface ResumoCategoria {
  categoria: string;
  itens: number;
  controlados: number;
  acima: number;
  abaixo: number;
  zerados: number;
  /** Texto do estoque atual: a soma quando todos os itens usam a mesma unidade; senão quantos têm saldo. */
  atual: string;
  /** Texto do mínimo: a soma dos pontos de pedido (mesma unidade) ou quantos itens têm mínimo. */
  minimo: string;
  /** % dos itens controlados que estão acima do mínimo (0 a 100). */
  nivel: number;
}

export function resumirCategoria(categoria: string, itens: ItemEstoque[]): ResumoCategoria {
  const daCategoria = itens.filter((i) => i.categoria === categoria);
  const controlados = daCategoria.filter(controlado);
  const abaixo = controlados.filter(abaixoDoMinimo);
  const unidades = new Set(daCategoria.map((i) => i.unidade));
  const unidade = unidades.size === 1 ? [...unidades][0] : null;
  const comMinimo = daCategoria.filter((i) => i.pontoPedido != null);
  const atual = unidade
    ? comUnidade(daCategoria.reduce((t, i) => t + Math.max(0, i.saldo), 0), unidade)
    : `${daCategoria.filter((i) => i.saldo > 0).length} de ${daCategoria.length} itens com saldo`;
  const minimo = comMinimo.length === 0
    ? 'sem mínimo'
    : unidade && comMinimo.length === daCategoria.length
    ? comUnidade(comMinimo.reduce((t, i) => t + (i.pontoPedido ?? 0), 0), unidade)
    : `${comMinimo.length} ${comMinimo.length === 1 ? 'item' : 'itens'} com mínimo`;
  return {
    categoria,
    itens: daCategoria.length,
    controlados: controlados.length,
    acima: controlados.length - abaixo.length,
    abaixo: abaixo.length,
    zerados: abaixo.filter((i) => i.situacao === 'ZERADO').length,
    atual,
    minimo,
    nivel: controlados.length ? Math.round(((controlados.length - abaixo.length) / controlados.length) * 100) : 0,
  };
}

// Tipos da programação de produção do agente de PCP (vem do serviço nomus-local, rota /api/programacao).

export type SetorId = 'corte' | 'corteForro' | 'pintura' | 'colagem' | 'expedicao' | 'logistica';
export const SETORES: { id: SetorId; nome: string }[] = [
  { id: 'corte', nome: 'Corte' },
  { id: 'corteForro', nome: 'Corte/Forro' },
  { id: 'pintura', nome: 'Pintura' },
  { id: 'colagem', nome: 'Colagem' },
  { id: 'expedicao', nome: 'Expedição' },
  { id: 'logistica', nome: 'Logística' },
];

export interface UsoSetor { m2: number; capacidade: number; ocupacao: number }
export type UsoDosSetores = Record<SetorId, UsoSetor>;
export interface Quantidade { nome: string; quantidade: number }

export interface MateriaisProgramacao {
  bobinaKg: number;
  bobinaPorPerfil: Quantidade[];
  chapaForroM: number;
  chapaForroPorCor: Quantidade[];
  /** Bobina da chapa forro (uma por cor): fora de bobinaKg. */
  bobinaForroKg?: number;
  bobinaForroPorCor?: Quantidade[];
  /** Forro de PVC (comprado pronto) das telhas forro PVC. */
  forroPvcM?: number;
  forroPvcPorCor?: Quantidade[];
  epsM: number;
  pirM: number;
  colaTubos: number;
  tintaKg: number;
  tintaPorCor: Quantidade[];
}

export interface PedidoDoDia {
  numero: number;
  codigo: string;
  cliente: string;
  cidade: string;
  rotaNumero: number | null;
  regiao: string;
  prazo: string | null;
  bobinaKg: number;
  m2: number;
  perfil: string;
  cor: string;
  novo: boolean;
  temRecebivel: boolean;
  /** Saldo a receber do pedido inteiro. */
  aReceber: number;
  /** Quanto entra com a carga deste dia (pedido dividido: tudo na última parte). */
  aReceberNoDia: number;
  /** Saiu da carteira (entregue/cancelado) depois de a semana ser gravada. */
  foraDaCarteira: boolean;
  /** Pedido maior que a capacidade de um dia, dividido em dias seguidos (cada parte carrega no dia seguinte). */
  parte?: { numero: number; de: number } | null;
  /** Etapa adiantada para um dia anterior (data), quando o setor tinha folga. */
  cortadoEm?: string | null;
  forroCortadoEm?: string | null;
  pintadoEm?: string | null;
  /** Metros de chapa forro a cortar. */
  forroM?: number;
}

/** Serviço de um dia seguinte feito neste dia porque o setor tinha folga. */
export interface Adiantado {
  numero: number;
  codigo: string;
  cliente: string;
  perfil?: string;
  cor?: string;
  parte: { numero: number; de: number } | null;
  /** Dia em que o pedido está programado (colagem e expedição). */
  producao: string;
  m: number;
  /** Bobina que precisa estar disponível para este corte (zero na chapa forro e na pintura). */
  bobinaKg: number;
}

export const ETAPAS_ADIANTADAS = [
  { id: 'corte', nome: 'Corte da telha' },
  { id: 'corteForro', nome: 'Corte da chapa forro' },
  { id: 'pintura', nome: 'Pintura' },
] as const;

export interface LinhaDeCorte extends Adiantado {
  adiantado: boolean;
}

export type ListaDeCorte = Record<'corte' | 'corteForro', LinhaDeCorte[]>;

/** Corte num sábado, dia sem produção: ele ganha o seu próprio cartão na tela e folha no relatório. */
export const corteEmDiaSeparado = (dia: DiaProgramado) => new Date(`${dia.corte}T12:00:00Z`).getUTCDay() === 6;

/**
 * A ocupação de cada setor na data de `dia`: o corte é o que se corta nessa data (para a produção seguinte); os demais,
 * o que se produz nela.
 */
export function setoresDoDia(dia: DiaProgramado): UsoDosSetores {
  if (dia.corteNesteDia === undefined) return dia.setores;
  const parado = (s: UsoDosSetores['corte']) => ({ ...s, m2: 0, ocupacao: 0 });
  return {
    ...dia.setores,
    corte: dia.corteNesteDia?.setores.corte ?? parado(dia.setores.corte),
    corteForro: dia.corteNesteDia?.setores.corteForro ?? parado(dia.setores.corteForro),
  };
}

export interface ParadaCarga { cidade: string; entregas: number; kg: number; m2: number; pedidos: string[] }

export interface CargaDoDia {
  regiao: string;
  rota: string;
  rotaNumero: number | null;
  pedidos: number;
  kg: number;
  m2: number;
  paradas: ParadaCarga[];
  semCoordenada: string[];
  aReceber: number;
  km: number;
  litros: number;
  diesel: number;
  pedagio: number | null;
}

export interface DiaProgramado {
  /** Dia do corte: 1 dia útil de corte antes da produção (segunda a sábado, sem feriado). */
  corte: string;
  dia: string;
  carrega: string;
  bobinaKg: number;
  m2: number;
  aReceber: number;
  regioes: string[];
  setores: UsoDosSetores;
  materiais: MateriaisProgramacao;
  materiaisComMargem: MateriaisProgramacao;
  pedidos: PedidoDoDia[];
  cargas: CargaDoDia[];
  adiantados?: Record<(typeof ETAPAS_ADIANTADAS)[number]['id'], Adiantado[]>;
  /** O que foi cortado (no dia `corte`) para a produção deste dia, mais o adiantado junto. */
  listaDeCorte?: ListaDeCorte;
  /** O que se corta na data deste dia, para a produção seguinte (null = sem corte nesta data). */
  corteNesteDia?: { para: string; setores: Pick<UsoDosSetores, 'corte' | 'corteForro'>; linhas: ListaDeCorte } | null;
}

export interface GrupoProgramacao {
  nome: string;
  pedidos: { codigo: string; cliente: string; rota: number | null; bobinaKg: number; metros: number }[];
  bobinaKg: number;
  metros: number;
}

export interface PedidoProgramado extends Omit<PedidoDoDia, 'parte' | 'aReceberNoDia' | 'foraDaCarteira'> {
  rota: string;
  dataEmissao: string;
  /** Consumo sem margem: "bobina:TR40", "bobinaForro:Branco", "forroPvc:Cumaru", "eps", "pir", "cola", "tinta:Branco". */
  consumo?: Record<string, number>;
}

/** Pedido cancelado que estava numa semana gravada: não entra em nenhuma conta, só é apontado. */
export interface PedidoCancelado {
  numero: number;
  codigo: string;
  cliente: string;
  cidade: string;
  /** Dia em que estava programado. */
  dia: string;
  m2: number;
  perfil: string;
  cor: string;
}

export interface SemanaProgramada {
  /** Falta quando o serviço de pedidos ainda é o antigo. */
  cancelados?: PedidoCancelado[];
  /** Corte já começado: a semana foi recalculada com a carteira atual. */
  emAndamento?: boolean;
  /** Gravada pelo PCP (não é mais recalculada); null = calculada pelo agente. */
  salva: { em: string; por: string } | null;
  nome: string;
  inicio: string;
  dias: DiaProgramado[];
  antigos: number;
  novos: number;
  comRecebivel: number;
  bobinaKg: number;
  metrosDeChapa: number;
  metrosDeTelha: number;
  aReceber: number;
  ocupacao: number;
  setores: UsoDosSetores;
  avisos: string[];
  grupos: { porPerfil: GrupoProgramacao[]; porCor: GrupoProgramacao[]; porRegiao: GrupoProgramacao[] };
  materiais: MateriaisProgramacao;
  materiaisComMargem: MateriaisProgramacao;
  pedidos: PedidoProgramado[];
}

export interface RegrasProgramacao {
  bobinaKgPorSemana: number;
  maximoAntigos: number;
  minimoComRecebivel: number;
  dataDeCorte: string;
  capacidade: Record<SetorId, number>;
  margemDeMaterial: number;
  precoDiesel: number;
  kmPorLitro: number;
  /** Dias sem produção além dos feriados nacionais. */
  feriados: string[];
}

/** Pedido da carteira que pode ser incluído à mão numa semana. */
export interface PedidoDisponivel {
  numero: number;
  codigo: string;
  cliente: string;
  cidade: string;
  rotaNumero: number | null;
  prazo: string | null;
  bobinaKg: number;
  m2: number;
  perfil: string;
  cor: string;
  aReceber: number;
  onde: { inicio: string; nome: string; gravada: boolean } | null;
}

/** Semana para onde um pedido pode ser transferido (do mês atual até 2 meses à frente). */
export interface DestinoTransferencia {
  inicio: string;
  nome: string;
  periodo: string;
  gravada: boolean;
  dias: string[];
}

export interface ProgramacaoDoMes {
  destinos: DestinoTransferencia[];
  regras: RegrasProgramacao & { alteradoEm: string | null; alteradoPor: string };
  regrasPadrao: RegrasProgramacao;
  disponiveis: PedidoDisponivel[];
  mes: string;
  geradoEm: string;
  ultimaSync: string | null;
  parametros: {
    bobinaKgPorSemana: number;
    kgPorMetroDeChapa: number;
    dataDeCorte: string;
    maximoAntigos: number;
    minimoComRecebivel: number;
    capacidadeDiaria: Record<SetorId, number>;
    margemDeMaterial: number;
  };
  logistica: { kmPorLitro: number; precoDiesel: number; fatorDeEstrada: number; kmUrbanoPorEntregaExtra: number };
  carteira: { pedidos: number; bobinaKg: number; novos: number; sobraPedidos: number; sobraBobinaKg: number };
  semanasOcultas: string[];
  semanas: SemanaProgramada[];
}

// ---- Formatação usada pelas peças da tela ----

const DIAS_DA_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const num = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
export const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const nomeDoDia = (iso: string) => DIAS_DA_SEMANA[new Date(`${iso}T12:00:00`).getDay()];
/** "ter 08/12" */
export const rotuloCurto = (iso: string) => `${nomeDoDia(iso).slice(0, 3).toLowerCase()} ${diaCurto(iso)}`;
/** Para busca sem diferenciar acento e maiúscula. */
export const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

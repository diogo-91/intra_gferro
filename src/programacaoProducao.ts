// Tipos da programação de produção proposta pelo agente de PCP (vem do serviço nomus-local, rota /api/programacao).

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
  epsM: number;
  pirM: number;
  colaTubos: number;
  tintaKg: number;
  tintaPorCor: Quantidade[];
}

export interface PedidoDoDia {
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
  /** Pedido maior que a capacidade de um dia, dividido em dias seguidos (cada parte carrega no dia seguinte). */
  parte?: { numero: number; de: number } | null;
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
  regioes: string[];
  setores: UsoDosSetores;
  materiais: MateriaisProgramacao;
  materiaisComMargem: MateriaisProgramacao;
  pedidos: PedidoDoDia[];
  cargas: CargaDoDia[];
}

export interface GrupoProgramacao {
  nome: string;
  pedidos: { codigo: string; cliente: string; rota: number | null; bobinaKg: number; metros: number }[];
  bobinaKg: number;
  metros: number;
}

export interface PedidoProgramado extends Omit<PedidoDoDia, 'regiao' | 'parte'> {
  rota: string;
  regiao: string;
  dataEmissao: string;
  aReceber: number;
}

export interface SemanaProgramada {
  /** Corte já começado: a semana foi recalculada com a carteira atual. */
  emAndamento?: boolean;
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

export interface ProgramacaoDoMes {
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

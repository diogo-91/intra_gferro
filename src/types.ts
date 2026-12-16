export type TabType =
  | 'dashboard'
  | 'vendas'
  | 'financeiro'
  | 'programacao'
  | 'saidas'
  | 'financeiro-eps'
  | 'financeiro-comissoes'
  | 'financeiro-cancelados'
  | 'financeiro-fluxo-caixa'
  | 'dashboard-pedidos'
  | 'pedidos-problematicos'
  | 'pedidos-combinados'
  | 'pedidos-formato-2'
  | 'pedidos-em-aberto-pcp'
  | 'dashboard-entregas'
  | 'dashboard-mapa'
  | 'producao'
  | 'dashboard-estoque'
  | 'dashboard-programacao'
  | 'dashboard-organograma'
  | 'dashboard-ordem-servico'
  | 'dashboard-credix'
  | 'credix-pedidos'
  | 'credix-loja'
  | 'credix-carteiras'
  | 'credix-clientes'
  | 'credix-relatorios'
  | 'credix-configuracoes'
  | 'pedidos'
  | 'gestao'
  | 'informativos'
  | 'comunicados'
  | 'documentos'
  | 'servicos'
  | 'qualidade'
  | 'pessoas'
  | 'chat'
  | 'departamentos'
  | 'ia-assistente'
  | 'usuarios';

export type StatusPedidoGestao = 'AGUARDANDO' | 'PEDIDO LIBERADO' | 'EM PRODUÇÃO' | 'EXPEDIÇÃO' | 'ROTA DE ENTREGA' | 'ENCERRADO' | 'CANCELADO';
export type StatusAtendimentoPedido = 'Aguardando programação' | 'Aguardando compras' | 'Aguardando produção' | 'Em análise' | 'Aguardando retorno' | 'Pronto para entrega' | 'Concluído';

export interface HistoricoPedidoGestao {
  id: string;
  usuario: string;
  acao: string;
  criadoEm: string;
}

export interface PedidoGestao {
  id: number;
  codigoPedido: string;
  dataEmissao: string;
  dataModificacao?: string;
  idPessoaCliente?: number;
  cliente: string;
  telefone: string;
  cidade: string;
  idPessoaVendedor?: number;
  vendedor: string;
  valorTotal: number;
  prazoNomus?: string;
  prazoOriginal: string;
  prazo: string;
  observacoesNomus: string;
  observacao: string;
  produtos: string[];
  quantidadeItens: number;
  status: StatusPedidoGestao;
  atendimento: StatusAtendimentoPedido;
  responsavel: string;
  atualizadoEm?: string;
  atualizadoPor?: string;
  historico: HistoricoPedidoGestao[];
  /** Parte do pedido já produzida e entregue (lançamento manual): o resto continua em aberto. */
  andamentoParcial?: import('./data/andamentoParcialPedidos').AndamentoParcialDoPedido;
}

export interface PainelPedidosGestao {
  pedidos: PedidoGestao[];
  atualizadoEm: string;
  sincronizando: boolean;
  origem: 'nomus' | 'cache-inicial';
}

export interface VendedorRanking {
  nome: string;
  pedidos: number;
  valorTotal: number;
  metrosQuadrados: number;
  pedidosParafusos: number;
  quantidadeParafusos: number;
  valorParafusos: number;
  pedidosComFrete: number;
  valorFrete: number;
  ticketMedio: number;
  valorRecebido: number;
  /** Campos do fechamento comercial oficial (presentes em Agosto/2026). */
  percentualIndicado?: number | null;
  comissaoVendas?: number | null;
  comissaoFretes?: number | null;
  pedidosCodigos?: string[];
  observacao?: string;
  fechamentoOficial?: boolean;
}

export interface PedidoVendedorDetalhe {
  id: number;
  codigo: string;
  dataEmissao: string;
  quantidadeItens: number;
  quantidadeParafusos: number;
  valorRecebido: number;
  valorPendente: number;
  valorTotal: number;
  valorFrete: number;
}

export interface ProdutoRanking {
  nome: string;
  valorTotal: number;
  quantidade: number;
  unidade: string;
}

export interface ResumoVendas {
  /** Só no resumo de uma loja: a meta do mês definida em Gestão (ou a padrão da loja). */
  metaVendas?: number;
  totalVendas: number;
  totalValorParafusos: number;
  totalFrete: number;
  valorRecebidoPedidos: number;
  valorPendentePedidos: number;
  financeiroPedidosCarregando: boolean;
  totalPedidos: number;
  totalMetrosQuadrados: number;
  vendedoresAtivos: number;
  produtos: ProdutoRanking[];
  atualizadoEm: string;
  fechamentoOficial?: boolean;
}

export interface ComparativoMensalVendasItem {
  mes: string;
  rotulo: string;
  totalVendas: number;
  totalPedidos: number;
  vendedoresAtivos: number;
  ticketMedio: number;
  valorRecebido: number;
  valorPendente: number;
  totalValorParafusos: number;
  totalFrete: number;
  financeiroCarregando: boolean;
}

// ================== Produção (app irmão "GFERO - APONTAMENTO PRODUCAO") ==================

export type StatusCardProducao = 'EM_PRODUCAO' | 'PARADO' | 'AGUARDANDO' | 'CONCLUIDO';

export interface CardProducao {
  idOrdem: number;
  nomeOrdem: string;
  pedido?: string;
  idPedido?: number;
  idProduto?: number;
  produto?: string;
  codigoProduto?: string;
  quantidade?: string;
  unidadeMedida?: string;
  statusOrdem?: string;
  valorTotal?: string;
  descricao?: string;
  dataPedido?: string;
  operacao?: number;
  idOperacaoOrdem?: number;
  coluna: string;
  status: StatusCardProducao;
  dataHoraInicial?: string | null;
  operadorAtual?: string | null;
  motivoParada?: string | null;
  tempoGravadoMs: number;
  etapasConcluidas: number;
  totalEtapas: number;
  /** Roteiro inteiro da ordem, na ordem das operações. */
  etapas?: { coluna: string; feita: boolean; aberta: boolean }[];
}

export interface ColunaKanbanProducao {
  nome: string;
  cards: CardProducao[];
}

export interface KanbanProducao {
  colunas: ColunaKanbanProducao[];
  filaAguardando: CardProducao[];
  concluidos: CardProducao[];
  atualizadoEm: string;
}

export interface MaterialPlanejamento {
  codigo: string;
  descricao: string;
  unidadeMedida: string;
  quantidade: number;
}

// Item já agendado no calendário de Planejamento da Produção (app irmão
// Apontamento de Produção, aba "Planejamento" — protegida por senha lá).
export interface ItemPlanejamentoProducao {
  id: string;
  idOrdem: number;
  idOperacaoOrdem: number;
  nomeOrdem: string;
  pedido?: string;
  idPedido?: number;
  idProduto?: number;
  produto?: string;
  codigoProduto?: string;
  quantidade?: string;
  unidadeMedida?: string;
  valorTotal?: string;
  data: string; // aaaa-mm-dd — dia agendado pra iniciar a produção
  criadoEm: string; // ISO
  atrasado?: boolean;
  materiais: MaterialPlanejamento[];
}

export interface QuantidadeProduzida {
  unidade: string;
  total: number;
}

export interface CentroProducao {
  centro: string;
  apontamentos: number;
  ordens: number;
  tempoMs: number;
  quantidades: QuantidadeProduzida[];
  /** Estimado (rateio do valor do pedido) — nunca um número exato do Nomus. Pode vir null. */
  valorProduzido: number | null;
}

export interface ApontamentoDetalhado {
  id: number;
  centro: string;
  idOrdem: number;
  nomeOrdem: string;
  pedido?: string | null;
  operacao: number;
  descricaoEtapa: string;
  quantidade: number | null;
  unidadeMedida: string | null;
  funcionario: string;
  dataHoraInicial: string;
  dataHoraFinal: string;
  duracaoMs: number;
  /** Estimado (rateio do valor do pedido) — nunca um número exato do Nomus. Pode vir null. */
  valorProduzido: number | null;
}

export interface RelatorioProducao {
  porCentro: CentroProducao[];
  detalhado: ApontamentoDetalhado[];
  totalApontamentos: number;
  atualizadoEm: string;
  /** Produção lançada à mão (não apontada no Nomus) que já está somada neste relatório. */
  lancamentosManuais?: Array<{ pedido: string; data: string; quantidade: number; unidade: string; centros: string[] }>;
}

export interface ContaReceber {
  id: string;
  cliente: string;
  categoria: string;
  /** Grupo superior da classificação (ex.: "Receita Bruta") — ver src/data/classificacoesFinanceiras.ts. */
  grupo?: string;
  valor: number;
  /** Data efetiva pro calendário — é a replanejada quando existe, senão a do Nomus. */
  vencimento: string;
  status: 'Em Dia' | 'A Vencer' | 'Vencida';
  /** Presente só quando o usuário moveu esta conta pra outro dia (replanejamento local, não altera o Nomus). */
  vencimentoOriginal?: string;
}

export interface ContaPagar {
  id: string;
  fornecedor: string;
  categoria: string;
  /** Grupo superior da classificação (ex.: "Despesa Administrativa") — ver src/data/classificacoesFinanceiras.ts. */
  grupo?: string;
  valor: number;
  /** Data efetiva pro calendário — é a replanejada quando existe, senão a de agendamento do Nomus (não a de vencimento contratual). */
  vencimento: string;
  status: 'Agendada' | 'A Vencer' | 'Vencida';
  /** Presente só quando o usuário moveu esta conta pra outro dia (replanejamento local, não altera o Nomus). */
  vencimentoOriginal?: string;
}

export interface FluxoCaixaMes {
  mes: string;
  receitas: number;
  despesas: number;
}

export interface ContaConcluida {
  id: string;
  tipo: 'receber' | 'pagar';
  /** Nome do cliente (receber) ou fornecedor (pagar). */
  pessoa: string;
  categoria: string;
  /** Grupo superior da classificação — ver src/data/classificacoesFinanceiras.ts. */
  grupo?: string;
  valor: number;
  /** Data em que foi de fato baixada/liquidada no Nomus. */
  dataBaixa: string;
}

export interface ResumoFinanceiro {
  /** "AAAA-MM" do mês selecionado no filtro (não necessariamente o mês corrente). */
  mesReferencia: string;
  faturamentoMes: number;
  variacaoFaturamento: number;
  totalReceber: number;
  totalPagar: number;
  /** Recebido - Pago no mês corrente (movimentação real de caixa, não o saldo bancário). */
  saldoMes: number;
  valorVencidoReceber: number;
  inadimplencia: number;
  fluxoCaixa: FluxoCaixaMes[];
  contasReceber: ContaReceber[];
  contasPagar: ContaPagar[];
  /** Contas já baixadas (recebidas/pagas) dentro do mês selecionado — pra aba "Concluídas". */
  contasConcluidas: ContaConcluida[];
  atualizadoEm: string;
}

export interface DreLinha {
  codigoGrupo: string;
  grupo: string;
  programado: number;
  realizado: number;
  contas: DreConta[];
}

export interface DreConta {
  codigo: string;
  nome: string;
  programado: number;
  realizado: number;
}

export interface DreFinanceira {
  versao: 2;
  mesReferencia: string;
  linhas: DreLinha[];
  atualizadoEm: string;
}

export interface User {
  id: string;
  name: string;
  role: string;
  department: string;
  email: string;
  phone: string;
  ramal: string;
  avatar: string;
  shift: string;
  hireDate: string;
  isCipaMember?: boolean;
}

export interface Comunicado {
  id: string;
  title: string;
  summary: string;
  content: string;
  author: {
    name: string;
    role: string;
    avatar: string;
  };
  category: 'Institucional' | 'Segurança' | 'Eventos' | 'Operações' | 'Recursos Humanos';
  date: string;
  pinned?: boolean;
  image?: string;
  likes: number;
  likedByMe?: boolean;
  commentsCount: number;
  comments?: Comment[];
  tags: string[];
}

export interface Comment {
  id: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  createdAt: string;
}

export interface Documento {
  id: string;
  title: string;
  description: string;
  category: 'Normas de Segurança' | 'Recursos Humanos' | 'Qualidade & ISO' | 'TI & Sistemas' | 'Formulários';
  fileType: 'PDF' | 'DOCX' | 'XLSX' | 'ZIP';
  fileSize: string;
  version: string;
  updatedAt: string;
  downloads: number;
  requiredFor: string;
}

export interface Chamado {
  id: string;
  protocolo: string;
  departamentoId: string;
  departamentoNome: string;
  categoria: string;
  assunto: string;
  descricao: string;
  prioridade: 'Baixa' | 'Média' | 'Alta' | 'Urgente';
  status: 'Aberto' | 'Em atendimento' | 'Aguardando solicitante' | 'Resolvido' | 'Encerrado' | 'Cancelado';
  solicitanteNome: string;
  solicitanteEmail: string;
  solicitanteDepartamento: string;
  contato?: string;
  local?: string;
  patrimonio?: string;
  impacto?: string;
  dataDesejada?: string;
  responsavel?: string;
  prazo?: string;
  solucao?: string;
  encerradoEm?: string;
  criadoEm: string;
  atualizadoEm: string;
  interacoes: ChamadoInteracao[];
}

export interface ChamadoInteracao {
  id: string;
  tipo: 'mensagem' | 'nota_interna' | 'evento';
  conteudo: string;
  autorNome: string;
  autorEmail: string;
  criadoEm: string;
}

export interface Colaborador {
  id: string;
  name: string;
  role: string;
  department: 'Operações & Siderurgia' | 'Engenharia & Qualidade' | 'Recursos Humanos' | 'Financeiro' | 'Comercial & Vendas' | 'Logística' | 'TI & Sistemas';
  email: string;
  ramal: string;
  whatsapp: string;
  avatar: string;
  location: string;
  status: 'Disponível' | 'Em Reunião' | 'Em Férias' | 'Em Turno de Fábrica';
  birthMonthDay: string; // e.g. "12/08"
}

export interface ChatChannel {
  id: string;
  name: string;
  description: string;
  category: 'Canais de Trabalho' | 'Geral & Social' | 'Projetos & ISO';
  unreadCount?: number;
  isPrivate?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderRole?: string;
  content: string;
  timestamp: string;
  createdAt?: string;
  channelId?: string; // If null/undefined, it's a DM
  receiverId?: string;
  attachments?: { name: string; url: string; size: string }[];
}

export interface ChatContato {
  id: string;
  name: string;
  email: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  manager?: {
    name: string;
    role: string;
    avatar: string;
    email: string;
    ramal: string;
  };
  description: string;
  memberCount: number;
  ramal: string;
  location: string;
  color: string;
  keyProjects: string[];
  responsibilities: string[];
}

export interface Funcionario {
  id: string;
  nome: string;
  cargo: string;
  setor: string;
  email?: string;
  telefone?: string;
  dataAdmissao?: string; // aaaa-mm-dd
  dataNascimento?: string; // aaaa-mm-dd
  status: 'Ativo' | 'Inativo' | 'Férias';
  criadoEm: string; // ISO
}

export interface Enquete {
  id: string;
  pergunta: string;
  opcoes: string[];
  votos: number[]; // mesmo tamanho de opcoes — contagem por opção
  criadoEm: string; // ISO
}

// ---- SAC / Pós-Vendas ----
// Atendimento externo ao cliente (reclamação, dúvida, troca, devolução...).
// O SAC é sempre o responsável pelo atendimento; "solicitações internas"
// pedem análise de outro setor SEM transferir a responsabilidade.

export type SacStatus =
  | 'Novo'
  | 'Em atendimento'
  | 'Em análise interna'
  | 'Aguardando Qualidade'
  | 'Aguardando Produção'
  | 'Aguardando Logística'
  | 'Aguardando Comercial'
  | 'Aguardando Financeiro'
  | 'Aguardando cliente'
  | 'Solução proposta'
  | 'Resolvido'
  | 'Cancelado'
  | 'Improcedente';

export type SacPrioridade = 'Baixa' | 'Normal' | 'Alta' | 'Urgente';

export type SacProcedencia = 'Não analisado' | 'Procedente' | 'Parcialmente procedente' | 'Improcedente';

export type SacTipoAtendimento =
  | 'Reclamação de qualidade'
  | 'Divergência de quantidade'
  | 'Material avariado'
  | 'Produto incorreto'
  | 'Atraso na entrega'
  | 'Problema com transporte'
  | 'Problema com nota fiscal'
  | 'Problema comercial'
  | 'Solicitação de certificado'
  | 'Dúvida técnica'
  | 'Troca'
  | 'Devolução'
  | 'Solicitação de crédito'
  | 'Elogio'
  | 'Sugestão'
  | 'Outros';

export type SacCanal = 'Telefone' | 'WhatsApp' | 'E-mail' | 'Site' | 'Presencial' | 'Vendedor' | 'Outro';

export type SacDepartamentoInterno = 'Qualidade' | 'Produção' | 'PCP' | 'Logística' | 'Comercial' | 'Financeiro' | 'Tecnologia' | 'Outro';

export type SacStatusSolicitacao = 'Pendente' | 'Em análise' | 'Respondido' | 'Cancelado';

export type SacTipoSolucao =
  | 'Orientação ao cliente'
  | 'Reposição de material'
  | 'Troca'
  | 'Devolução'
  | 'Reentrega'
  | 'Crédito'
  | 'Desconto'
  | 'Bonificação'
  | 'Ressarcimento'
  | 'Emissão de novo documento'
  | 'Novo certificado'
  | 'Ajuste financeiro'
  | 'Reclamação improcedente'
  | 'Outro';

export type SacStatusAprovacao = 'Aguardando aprovação' | 'Aprovado' | 'Reprovado';

export interface SacAnexo {
  id: string;
  nome: string;
  url: string;
  tipo: string; // mime type
  tamanho: number; // bytes
  descricao?: string;
  enviadoPor: string;
  criadoEm: string; // ISO
}

export interface SacInteracao {
  id: string;
  data: string; // ISO
  usuario: string;
  canal: SacCanal;
  tipo: 'Ligação' | 'WhatsApp' | 'E-mail' | 'Reunião' | 'Retorno ao cliente' | 'Informação recebida' | 'Observação';
  descricao: string;
  anexos: SacAnexo[];
}

export interface SacRespostaSolicitacao {
  parecer: string;
  descricaoTecnica?: string;
  anexos: SacAnexo[];
  responsavel: string;
  data: string; // ISO
}

export interface SacSolicitacaoInterna {
  id: string;
  departamento: SacDepartamentoInterno;
  usuarioResponsavel?: string;
  solicitacao: string;
  prazo?: string; // ISO
  prioridade: SacPrioridade;
  status: SacStatusSolicitacao;
  anexos: SacAnexo[];
  resposta?: SacRespostaSolicitacao;
  criadoPor: string;
  criadoEm: string; // ISO
}

export interface SacNaoConformidade {
  numero: string; // NC-000001
  departamentoResponsavel: SacDepartamentoInterno;
  descricao: string;
  causa?: string;
  acaoCorretiva?: string;
  status: 'Aberta' | 'Em andamento' | 'Concluída';
  responsavel?: string;
  dataConclusao?: string; // ISO
  criadoEm: string; // ISO
}

export interface SacSolucao {
  tipo: SacTipoSolucao;
  descricao: string;
  quantidadeEnvolvida?: string;
  valorFinanceiro?: number;
  necessitaAprovacao: boolean;
  statusAprovacao?: SacStatusAprovacao;
  aprovador?: string;
  dataAprovacao?: string; // ISO
  observacoes?: string;
  definidoPor: string;
  definidoEm: string; // ISO
}

export interface SacHistoricoEvento {
  id: string;
  usuario: string;
  acao: string;
  valorAnterior?: string;
  valorNovo?: string;
  data: string; // ISO
}

export interface SacProdutoReclamado {
  id: string;
  produto: string;
  descricao?: string;
  codigo?: string;
  bitola?: string;
  espessura?: string;
  largura?: string;
  comprimento?: string;
  quantidadeVendida?: string;
  quantidadeReclamada?: string;
  unidadeMedida?: string;
  peso?: string;
  lote?: string;
  corrida?: string;
  certificado?: boolean;
  numeroCertificado?: string;
}

export interface SacAtendimento {
  id: string;
  protocolo: string; // SAC-000001

  // Dados do cliente
  cliente: string;
  nomeFantasia?: string;
  cnpjCpf?: string;
  contato?: string;
  telefone?: string;
  whatsapp?: string;
  email?: string;
  cidade?: string;
  estado?: string;

  // Dados comerciais
  vendedor?: string;
  numeroPedido?: string;
  numeroNF?: string;
  dataVenda?: string; // aaaa-mm-dd
  dataEmissaoNF?: string; // aaaa-mm-dd
  dataEntrega?: string; // aaaa-mm-dd
  transportadora?: string;
  numeroOC?: string;

  // Produtos envolvidos
  produtos: SacProdutoReclamado[];

  // Dados do atendimento
  tipo: SacTipoAtendimento;
  assunto: string;
  descricao: string;
  prioridade: SacPrioridade;
  canal: SacCanal;
  responsavelSac?: string;
  prazo?: string; // ISO

  status: SacStatus;

  // Procedência
  procedencia: SacProcedencia;
  procedenciaMotivo?: string;
  procedenciaResponsavel?: string;
  procedenciaData?: string; // ISO

  naoConformidade?: SacNaoConformidade;
  solucao?: SacSolucao;

  // Encerramento
  clienteComunicado?: boolean;
  canalComunicacaoEncerramento?: SacCanal;
  clienteConfirmouSolucao?: 'Sim' | 'Não' | 'Não aplicável';
  observacaoFinal?: string;
  dataResolucao?: string; // ISO

  // Motivo de cancelamento/reabertura
  motivoCancelamento?: string;
  motivoReabertura?: string;

  interacoes: SacInteracao[];
  solicitacoesInternas: SacSolicitacaoInterna[];
  anexos: SacAnexo[];
  historico: SacHistoricoEvento[];

  criadoPor: string;
  criadoEm: string; // ISO
  atualizadoEm: string; // ISO
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  unread: boolean;
  type: 'seguranca' | 'rh' | 'comunicado' | 'chamado';
}

// Linha da tabela de Programação: conta a pagar vinda do Nomus ou conta manual.
export interface LinhaProgramacao {
  chave: string; // 'nomus-pagar-<id>' | 'nomus-pago-<id>' | 'manual-<id>'
  origem: 'nomus' | 'manual';
  id?: string; // id da conta manual
  contaNomusId?: string; // id da conta a pagar no Nomus (só linhas em aberto)
  data: string; // aaaa-mm-dd
  nome: string;
  criador: string | null; // só contas manuais — o Nomus não informa quem criou a conta a pagar
  valor: number | null;
  autorizado: boolean; // coluna "Pagamento"
  autorizadoPor: string | null;
  autorizacaoEditavel: boolean; // false para pagamentos já realizados no Nomus
  pago: boolean; // coluna "Status"
}

export interface RespostaProgramacao {
  mes: string; // AAAA-MM
  inicio?: string; // aaaa-mm-dd — presente quando o filtro é um período personalizado
  fim?: string; // aaaa-mm-dd
  atualizadoEm: string; // ISO
  contas: LinhaProgramacao[];
}

// Programação de contas (Financeiro > Programação)
export interface ProgramacaoConta {
  id: string;
  data: string; // aaaa-mm-dd
  nome: string;
  criador: string;
  valor?: number | null; // R$, opcional
  autorizado: boolean; // coluna "Pagamento": Autorizado / Não autorizado
  pago: boolean; // coluna "Status": Pago / Não pago
  criadoEm: string; // ISO
  atualizadoEm: string; // ISO
}

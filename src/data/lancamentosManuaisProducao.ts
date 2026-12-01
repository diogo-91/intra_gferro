// Produção que aconteceu mas não foi apontada no Nomus, informada pela GFERRO para fechar o mês. Soma só no
// Dashboard > Produção da intranet (tela, CSV e PDF): não grava nada no Nomus nem no app de Apontamento. Se a mesma
// produção for apontada depois no terminal, informe lá apenas o que falta (ou retire o lançamento daqui) para ela não
// contar duas vezes.

export interface LancamentoManualDeProducao {
  /** Dia em que conta na produção, "AAAA-MM-DD". */
  data: string;
  pedido: string;
  ordem: string;
  idOrdem: number;
  /** Na mesma unidade da ordem no Nomus. */
  quantidade: number;
  unidade: string;
  /** Valor da quantidade produzida, repartido igualmente entre as etapas (como o rateio do relatório). */
  valor: number;
  etapas: Array<{ centro: string; operacao: number; descricao: string }>;
}

export const LANCAMENTOS_MANUAIS_DE_PRODUCAO: LancamentoManualDeProducao[] = [
  {
    data: '2026-11-20',
    pedido: 'PD 02396',
    ordem: 'OS 03186 - 001',
    idOrdem: 3192,
    quantidade: 3120, // de 4.002 do pedido
    unidade: 'METRO QUADRADO',
    valor: 90480, // 3.120 × R$ 29,00 (R$ 116.058,00 ÷ 4.002)
    etapas: [
      { centro: 'CORTE', operacao: 10, descricao: 'Corte da telha' },
      { centro: 'EXPEDIÇÃO', operacao: 40, descricao: 'ESTOCAGEM' },
      { centro: 'LOGÍSTICA', operacao: 50, descricao: 'LOGÍSTICA - EM TRÂNSITO' },
    ],
  },
];

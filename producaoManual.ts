// Soma ao relatório do Apontamento a produção lançada manualmente (src/data/lancamentosManuaisProducao.ts).

import { LANCAMENTOS_MANUAIS_DE_PRODUCAO, type LancamentoManualDeProducao } from './src/data/lancamentosManuaisProducao';
import type { ApontamentoDetalhado, RelatorioProducao } from './src/types';

// Ordem do fluxo físico, só para encaixar um centro que o período ainda não tinha.
const ORDEM_DOS_CENTROS = ['CORTE', 'CORTE/DOBRA', 'PINTURA', 'COLAGEM', 'EXPEDIÇÃO', 'LOGÍSTICA'];
const posicaoDoCentro = (centro: string) => {
  const posicao = ORDEM_DOS_CENTROS.indexOf(centro);
  return posicao === -1 ? ORDEM_DOS_CENTROS.length : posicao;
};

const dataBr = (iso: string) => iso.split('-').reverse().join('/');
/** "20/11/2026 14:03:02" -> "2026-11-20". */
const diaDoApontamento = (dataHora: string | null | undefined) => (dataHora ?? '').slice(0, 10).split('/').reverse().join('-');

export function lancamentosDoPeriodo(inicio: string, fim: string, lancamentos = LANCAMENTOS_MANUAIS_DE_PRODUCAO): LancamentoManualDeProducao[] {
  return lancamentos.filter((lancamento) => lancamento.data >= inicio && lancamento.data <= fim);
}

/** Devolve um relatório novo (o recebido, que fica em cache, não é alterado) já com os lançamentos manuais do período. */
export function somarLancamentosManuais(
  relatorio: RelatorioProducao,
  inicio: string,
  fim: string,
  lancamentos = LANCAMENTOS_MANUAIS_DE_PRODUCAO
): RelatorioProducao {
  const doPeriodo = lancamentosDoPeriodo(inicio, fim, lancamentos);
  if (doPeriodo.length === 0) return relatorio;

  const porCentro = relatorio.porCentro.map((c) => ({ ...c, quantidades: c.quantidades.map((q) => ({ ...q })) }));
  const detalhado = [...relatorio.detalhado];
  let id = 0; // negativo: não se confunde com os apontamentos do Nomus

  for (const lancamento of doPeriodo) {
    const valorPorEtapa = lancamento.valor / lancamento.etapas.length;
    for (const etapa of lancamento.etapas) {
      let centro = porCentro.find((c) => c.centro === etapa.centro);
      if (!centro) {
        centro = { centro: etapa.centro, apontamentos: 0, ordens: 0, tempoMs: 0, quantidades: [], valorProduzido: null };
        const seguinte = porCentro.findIndex((c) => posicaoDoCentro(c.centro) > posicaoDoCentro(etapa.centro));
        porCentro.splice(seguinte === -1 ? porCentro.length : seguinte, 0, centro);
      }
      centro.apontamentos += 1;
      if (!detalhado.some((d) => d.centro === etapa.centro && d.idOrdem === lancamento.idOrdem)) centro.ordens += 1;
      const quantidade = centro.quantidades.find((q) => q.unidade === lancamento.unidade);
      if (quantidade) quantidade.total += lancamento.quantidade;
      else centro.quantidades.push({ unidade: lancamento.unidade, total: lancamento.quantidade });
      centro.valorProduzido = (centro.valorProduzido ?? 0) + valorPorEtapa;

      const apontamento: ApontamentoDetalhado = {
        id: --id,
        centro: etapa.centro,
        idOrdem: lancamento.idOrdem,
        nomeOrdem: lancamento.ordem,
        pedido: lancamento.pedido,
        operacao: etapa.operacao,
        descricaoEtapa: etapa.descricao,
        quantidade: lancamento.quantidade,
        unidadeMedida: lancamento.unidade,
        funcionario: 'Lançamento manual',
        dataHoraInicial: dataBr(lancamento.data),
        dataHoraFinal: dataBr(lancamento.data),
        duracaoMs: 0,
        valorProduzido: valorPorEtapa,
      };
      // A lista vem do mais recente para o mais antigo.
      const anterior = detalhado.findIndex((d) => diaDoApontamento(d.dataHoraFinal) <= lancamento.data);
      detalhado.splice(anterior === -1 ? detalhado.length : anterior, 0, apontamento);
    }
  }

  return {
    ...relatorio,
    porCentro,
    detalhado,
    totalApontamentos: relatorio.totalApontamentos - id,
    lancamentosManuais: doPeriodo.map((l) => ({
      pedido: l.pedido,
      data: l.data,
      quantidade: l.quantidade,
      unidade: l.unidade,
      centros: l.etapas.map((etapa) => etapa.centro),
    })),
  };
}

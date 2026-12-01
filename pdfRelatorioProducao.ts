// PDF do Relatório de Produção feito na intranet, no mesmo layout do app de Apontamento (server/relatorioProducaoPdf.js).
// Só é usado quando o período tem produção lançada à mão: o PDF do app não conhece esses lançamentos.

import type { ApontamentoDetalhado, RelatorioProducao } from './src/types';
import { formatarDuracao, formatarMoedaNumero, formatarNumeroBr, formatarUnidade } from './src/utils/producaoCampos';

/** Corta o texto (com "…" no fim) pra caber em `largura` pontos, na fonte/tamanho atuais do doc. */
function truncar(doc: PDFKit.PDFDocument, texto: string, largura: number): string {
  if (doc.widthOfString(texto) <= largura) return texto;
  let cortado = texto;
  while (cortado.length > 1 && doc.widthOfString(cortado + '…') > largura) cortado = cortado.slice(0, -1);
  return cortado + '…';
}

const COLUNAS: Array<{ titulo: string; largura: number; valor: (d: ApontamentoDetalhado) => string }> = [
  { titulo: 'Data/Hora', largura: 80, valor: (d) => d.dataHoraFinal ?? '—' },
  { titulo: 'Centro', largura: 55, valor: (d) => d.centro },
  { titulo: 'OS', largura: 62, valor: (d) => d.nomeOrdem ?? '—' },
  { titulo: 'Pedido', largura: 55, valor: (d) => d.pedido ?? '—' },
  { titulo: 'Etapa', largura: 75, valor: (d) => d.descricaoEtapa ?? '—' },
  { titulo: 'Produção', largura: 62, valor: (d) => (d.quantidade != null ? `${formatarNumeroBr(d.quantidade)} ${formatarUnidade(d.unidadeMedida)}` : '—') },
  { titulo: 'Colaborador', largura: 82, valor: (d) => d.funcionario ?? '—' },
  { titulo: 'Duração', largura: 44, valor: (d) => formatarDuracao(d.duracaoMs) },
];

export function gerarPdfRelatorioProducao(
  doc: PDFKit.PDFDocument,
  { periodoRotulo, relatorio, geradoEm }: { periodoRotulo: string; relatorio: RelatorioProducao; geradoEm: string }
): void {
  const margemX = doc.page.margins.left;
  const margemSuperior = doc.page.margins.top;
  const margemInferior = doc.page.margins.bottom;
  const larguraUtil = doc.page.width - margemX - doc.page.margins.right;

  doc.fontSize(18).font('Helvetica-Bold').fillColor('#000').text('Relatório de Produção', margemX, margemSuperior);
  doc.fontSize(11).font('Helvetica').fillColor('#555').text(`Período: ${periodoRotulo}`, margemX, doc.y + 4);
  doc.fontSize(9).fillColor('#888').text(`Gerado em ${geradoEm}`, margemX, doc.y + 2);

  for (const lancamento of relatorio.lancamentosManuais ?? []) {
    doc.fontSize(9).fillColor('#555').text(
      `Inclui lançamento manual (não apontado no Nomus): ${lancamento.pedido}, ${formatarNumeroBr(lancamento.quantidade)} ${formatarUnidade(lancamento.unidade)} em ${lancamento.data.split('-').reverse().join('/')} (${lancamento.centros.join(', ')}).`,
      margemX,
      doc.y + 4,
      { width: larguraUtil }
    );
  }

  let y = doc.y + 16;
  doc.fontSize(13).font('Helvetica-Bold').fillColor('#000').text('Resumo por centro de trabalho', margemX, y);
  y = doc.y + 8;

  doc.fontSize(9);
  if (relatorio.porCentro.length === 0) {
    doc.font('Helvetica').fillColor('#888').text('Nenhum apontamento registrado neste período.', margemX, y);
    y = doc.y;
  }
  for (const c of relatorio.porCentro) {
    const producao = c.quantidades.length
      ? c.quantidades.map((q) => `${formatarNumeroBr(q.total)} ${formatarUnidade(q.unidade)}`).join(', ')
      : 'sem produção registrada';
    const valor = c.valorProduzido != null ? ` · ${formatarMoedaNumero(c.valorProduzido)} (estimado)` : '';
    doc.fillColor('#000').font('Helvetica-Bold').text(c.centro, margemX, y, { continued: true });
    doc.font('Helvetica').text(`  ${producao} · ${c.ordens} ${c.ordens === 1 ? 'ordem' : 'ordens'} · ${formatarDuracao(c.tempoMs)}${valor}`);
    y = doc.y + 4;
  }

  y += 12;
  doc.fontSize(13).font('Helvetica-Bold').fillColor('#000').text('Apontamentos detalhados', margemX, y);
  y = doc.y + 10;

  const alturaLinha = 16;
  const desenharCabecalho = () => {
    let x = margemX;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#555');
    for (const coluna of COLUNAS) {
      doc.text(coluna.titulo, x, y, { width: coluna.largura, lineBreak: false });
      x += coluna.largura;
    }
    y += 12;
    doc.moveTo(margemX, y).lineTo(margemX + larguraUtil, y).strokeColor('#ccc').lineWidth(0.5).stroke();
    y += 4;
    doc.fillColor('#000').font('Helvetica').fontSize(8);
  };

  desenharCabecalho();
  if (relatorio.detalhado.length === 0) {
    doc.fontSize(9).fillColor('#888').text('Nenhum apontamento neste período.', margemX, y);
    return;
  }

  for (const apontamento of relatorio.detalhado) {
    if (y + alturaLinha > doc.page.height - margemInferior) {
      doc.addPage();
      y = margemSuperior;
      desenharCabecalho();
    }
    let x = margemX;
    for (const coluna of COLUNAS) {
      doc.text(truncar(doc, coluna.valor(apontamento), coluna.largura - 4), x, y, { width: coluna.largura, lineBreak: false });
      x += coluna.largura;
    }
    y += alturaLinha;
  }
}

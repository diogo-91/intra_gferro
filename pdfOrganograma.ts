// Desenha o organograma (departamentos e quem está em cada um) num PDFDocument A4 deitado já criado
// (ver server.ts, GET /api/dashboard/organograma/pdf).

import PDFDocument from 'pdfkit';
import { DEPARTAMENTOS, DEPARTAMENTO_TOPO, type OrganogramaDados } from './src/organograma';

type PDFDoc = InstanceType<typeof PDFDocument>;

const PRETO = '#141414';
const AMARELO = '#facc15';
const CINZA = '#566179';
const COLUNAS = 4;
const ESPACO = 14;
const CABECALHO = 28;
const LINHA = 15;

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** Preto ou branco, o que ler melhor em cima da cor. */
function corDoTexto(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? PRETO : '#ffffff';
}

export function gerarPdfOrganograma(doc: PDFDoc, dados: OrganogramaDados): void {
  const { left, right, top, bottom } = { left: doc.page.margins.left, right: doc.page.width - doc.page.margins.right, top: doc.page.margins.top, bottom: doc.page.height - doc.page.margins.bottom };
  const largura = right - left;
  const caixa = (largura - ESPACO * (COLUNAS - 1)) / COLUNAS;

  doc.rect(0, 0, doc.page.width, 58).fill(PRETO);
  doc.rect(0, 0, 10, 58).fill(AMARELO);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text('GFERRO  ·  Organograma da empresa', left, 20, { width: largura });
  doc.fillColor(CINZA).font('Helvetica').fontSize(9).text(
    `${dados.pessoas.length} funcionários em ${DEPARTAMENTOS.length} departamentos${dados.atualizadoEm ? `  ·  última mudança em ${dataHora(dados.atualizadoEm)}${dados.atualizadoPor ? ` por ${dados.atualizadoPor}` : ''}` : ''}`,
    left, 68, { width: largura },
  );

  const membros = (id: string) => dados.pessoas.filter((p) => p.depto === id).map((p) => p.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const altura = (id: string) => CABECALHO + 10 + Math.max(1, membros(id).length) * LINHA;

  const desenhar = (id: string, x: number, y: number, largura: number) => {
    const depto = DEPARTAMENTOS.find((d) => d.id === id)!;
    const nomes = membros(id);
    const h = altura(id);
    doc.roundedRect(x, y, largura, h, 5).lineWidth(1.2).fillAndStroke('#ffffff', depto.cor);
    doc.save().roundedRect(x, y, largura, CABECALHO, 5).clip().rect(x, y, largura, CABECALHO).fill(depto.cor).restore();
    doc.fillColor(corDoTexto(depto.cor)).font('Helvetica-Bold').fontSize(10.5).text(depto.nome, x + 10, y + 9, { width: largura - 52, lineBreak: false, ellipsis: true });
    doc.font('Helvetica-Bold').fontSize(10.5).text(String(nomes.length), x + largura - 38, y + 9, { width: 28, align: 'right' });
    doc.fillColor(PRETO).font('Helvetica').fontSize(10);
    if (!nomes.length) doc.fillColor(CINZA).text('Ninguém neste departamento.', x + 10, y + CABECALHO + 8, { width: largura - 20 });
    nomes.forEach((nome, i) => doc.text(nome, x + 10, y + CABECALHO + 8 + i * LINHA, { width: largura - 20, lineBreak: false, ellipsis: true }));
    return h;
  };

  // Quem comanda a produção fica no alto, no meio; os demais departamentos vêm abaixo, em linhas.
  let y = 92;
  const alturaTopo = altura(DEPARTAMENTO_TOPO);
  desenhar(DEPARTAMENTO_TOPO, left + (largura - caixa) / 2, y, caixa);
  y += alturaTopo + 22;

  const demais = DEPARTAMENTOS.filter((d) => d.id !== DEPARTAMENTO_TOPO);
  for (let i = 0; i < demais.length; i += COLUNAS) {
    const linha = demais.slice(i, i + COLUNAS);
    const alturaLinha = Math.max(...linha.map((d) => altura(d.id)));
    if (y + alturaLinha > bottom) { doc.addPage(); y = top; }
    const sobra = largura - (linha.length * caixa + (linha.length - 1) * ESPACO);
    linha.forEach((d, c) => desenhar(d.id, left + sobra / 2 + c * (caixa + ESPACO), y, caixa));
    y += alturaLinha + ESPACO;
  }

  // O rodapé fica dentro da margem de baixo: sem zerar a margem, o pdfkit abriria uma página só para ele.
  doc.page.margins.bottom = 0;
  doc.fillColor(CINZA).font('Helvetica').fontSize(8).text(`Gerado em ${dataHora(new Date().toISOString())} a partir do Organograma da intranet.`, left, doc.page.height - 24, { width: largura, lineBreak: false });
}

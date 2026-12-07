// Desenha o relatório completo de um dia da programação de produção (resumo, setores, material, pedidos e cargas) num
// PDFDocument A4 deitado já criado — ver server.ts, GET /api/dashboard/programacao/relatorio/pdf.

import PDFDocument from 'pdfkit';
import {
  SETORES,
  dataBr,
  diaCurto,
  moeda,
  nomeDoDia,
  num,
  type DiaProgramado,
  type MateriaisProgramacao,
  type PedidoDoDia,
  type ProgramacaoDoMes,
  type Quantidade,
  type SemanaProgramada,
} from './src/programacaoProducao';

type PDFDoc = InstanceType<typeof PDFDocument>;

interface Coluna { titulo: string; largura: number; direita?: boolean; quebra?: boolean }
interface Linha { celulas: string[]; negrito?: boolean; cor?: string; fundo?: string }

const AZUL = '#0b1f4a';
const CINZA = '#566179';

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const diaComNome = (iso: string) => `${nomeDoDia(iso).toLowerCase()}, ${diaCurto(iso)}`;

function limite(doc: PDFDoc) {
  return doc.page.height - doc.page.margins.bottom - 14; // o rodapé fica abaixo disto
}

/** Garante `altura` livre na página; devolve o y onde desenhar. */
function reservar(doc: PDFDoc, altura: number): number {
  if (doc.y + altura > limite(doc)) {
    doc.addPage();
    doc.y = doc.page.margins.top;
  }
  return doc.y;
}

function titulo(doc: PDFDoc, texto: string) {
  const x = doc.page.margins.left;
  const y = reservar(doc, 60) + 10;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(AZUL).text(texto, x, y);
  doc.y += 4;
}

/** Tabela com cabeçalho repetido a cada página; célula de coluna com `quebra` usa quantas linhas precisar. */
function tabela(doc: PDFDoc, colunas: Coluna[], linhas: Linha[]) {
  const x0 = doc.page.margins.left;
  const largura = colunas.reduce((t, c) => t + c.largura, 0);
  const fonte = (negrito?: boolean) => doc.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);

  const cortar = (texto: string, espaco: number) => {
    if (doc.widthOfString(texto) <= espaco) return texto;
    let t = texto;
    while (t.length > 1 && doc.widthOfString(`${t}…`) > espaco) t = t.slice(0, -1);
    return `${t}…`;
  };

  const cabecalho = () => {
    const y = doc.y;
    doc.rect(x0, y, largura, 15).fill('#eef2f9');
    let x = x0;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(CINZA);
    for (const c of colunas) {
      doc.text(c.titulo, x + 3, y + 4, { width: c.largura - 6, align: c.direita ? 'right' : 'left', lineBreak: false });
      x += c.largura;
    }
    doc.y = y + 15;
  };

  reservar(doc, 34);
  cabecalho();
  for (const linha of linhas) {
    fonte(linha.negrito);
    const altura = Math.max(14, ...colunas.map((c, i) => (c.quebra ? doc.heightOfString(linha.celulas[i] || ' ', { width: c.largura - 6 }) + 6 : 14)));
    if (doc.y + altura > limite(doc)) {
      doc.addPage();
      doc.y = doc.page.margins.top;
      cabecalho();
      fonte(linha.negrito);
    }
    const y = doc.y;
    if (linha.fundo) doc.rect(x0, y, largura, altura).fill(linha.fundo);
    doc.fillColor(linha.cor ?? '#000');
    let x = x0;
    colunas.forEach((c, i) => {
      const texto = linha.celulas[i] ?? '';
      const opcoes = { width: c.largura - 6, align: c.direita ? ('right' as const) : ('left' as const), lineBreak: Boolean(c.quebra) };
      doc.text(c.quebra ? texto : cortar(texto, c.largura - 6), x + 3, y + 3.5, opcoes);
      x += c.largura;
    });
    doc.moveTo(x0, y + altura).lineTo(x0 + largura, y + altura).strokeColor('#e3e7ef').lineWidth(0.5).stroke();
    doc.y = y + altura;
  }
}

/** Material do dia: o que separar (com a margem de segurança) ao lado do calculado sem margem. */
function linhasDeMaterial(com: MateriaisProgramacao, sem: MateriaisProgramacao): Linha[] {
  const linhas: Linha[] = [];
  const total = (nome: string, a: number, b: number, unidade: string, casas = 0) => {
    if (a > 0 || b > 0) linhas.push({ celulas: [nome, `${num(a, casas)} ${unidade}`, `${num(b, casas)} ${unidade}`], negrito: true });
  };
  const detalhes = (a: Quantidade[], b: Quantidade[], unidade: string, casas = 0) => {
    const semMargem = new Map(b.map((x) => [x.nome, x.quantidade]));
    for (const x of a) linhas.push({ celulas: [`     ${x.nome}`, `${num(x.quantidade, casas)} ${unidade}`, `${num(semMargem.get(x.nome) ?? 0, casas)} ${unidade}`] });
  };
  total('Bobina', com.bobinaKg, sem.bobinaKg, 'kg');
  detalhes(com.bobinaPorPerfil, sem.bobinaPorPerfil, 'kg');
  total('Chapa forro', com.chapaForroM, sem.chapaForroM, 'm');
  detalhes(com.chapaForroPorCor, sem.chapaForroPorCor, 'm');
  total('Isolante EPS', com.epsM, sem.epsM, 'm');
  total('Isolante PIR', com.pirM, sem.pirM, 'm');
  total('Cola', com.colaTubos, sem.colaTubos, 'tubos');
  total('Tinta', com.tintaKg, sem.tintaKg, 'kg', 1);
  detalhes(com.tintaPorCor, sem.tintaPorCor, 'kg', 1);
  return linhas;
}

function observacoes(p: PedidoDoDia): string {
  return [
    p.parte ? `parte ${p.parte.numero}/${p.parte.de}` : '',
    p.novo ? 'novo' : '',
    p.temRecebivel ? '' : 'quitado',
    p.foraDaCarteira ? 'saiu da carteira' : '',
  ].filter(Boolean).join(', ');
}

export interface DadosDoRelatorio {
  programacao: ProgramacaoDoMes;
  semana: SemanaProgramada;
  dia: DiaProgramado;
}

export function gerarPdfProgramacaoDia(doc: PDFDoc, { programacao, semana, dia }: DadosDoRelatorio) {
  const x = doc.page.margins.left;
  const larguraUtil = doc.page.width - x - doc.page.margins.right;
  const margem = num(programacao.parametros.margemDeMaterial * 100);

  doc.font('Helvetica-Bold').fontSize(17).fillColor(AZUL).text(`Programação de Produção — ${nomeDoDia(dia.dia)}, ${dataBr(dia.dia)}`, x, doc.page.margins.top);
  doc.font('Helvetica').fontSize(9).fillColor(CINZA);
  doc.text(
    `${semana.nome.split(' (')[0]} · ${semana.salva ? `gravada${semana.salva.por ? ` por ${semana.salva.por}` : ''} em ${dataHora(semana.salva.em)}` : 'calculada pelo agente, ainda não gravada (pode mudar)'}`,
    x,
    doc.y + 3,
  );
  doc.text(`Carteira do Nomus${programacao.ultimaSync ? ` sincronizada em ${dataHora(programacao.ultimaSync)}` : ''} · relatório gerado em ${dataHora(new Date().toISOString())}`, x, doc.y + 1);

  doc.font('Helvetica-Bold').fontSize(11).fillColor('#000')
    .text(`${dia.pedidos.length} pedidos · ${num(dia.m2)} m² de telha · ${num(dia.bobinaKg)} kg de bobina · ${moeda(dia.aReceber)} a receber`, x, doc.y + 8);
  doc.font('Helvetica').fontSize(9).fillColor('#000')
    .text(`Corte: ${diaComNome(dia.corte)}  ·  Pintura, colagem e expedição: ${diaComNome(dia.dia)}  ·  Carrega: ${diaComNome(dia.carrega)}`, x, doc.y + 3)
    .text(`Regiões: ${dia.regioes.join(', ') || '—'}`, x, doc.y + 2, { width: larguraUtil });

  titulo(doc, `Pedidos a produzir (na ordem de produção)`);
  tabela(doc, [
    { titulo: '#', largura: 20, direita: true },
    { titulo: 'Pedido', largura: 46 },
    { titulo: 'Cliente', largura: 134 },
    { titulo: 'Cidade', largura: 90 },
    { titulo: 'Rota', largura: 28, direita: true },
    { titulo: 'Perfil', largura: 70 },
    { titulo: 'Cor', largura: 74 },
    { titulo: 'Prazo', largura: 50 },
    { titulo: 'Telha (m²)', largura: 48, direita: true },
    { titulo: 'Bobina (kg)', largura: 52, direita: true },
    { titulo: 'A receber', largura: 70, direita: true },
    { titulo: 'Obs.', largura: 79, quebra: true },
  ], [
    ...dia.pedidos.map((p, i): Linha => ({
      celulas: [
        String(i + 1),
        p.codigo,
        p.cliente,
        p.cidade || 'não informada',
        p.rotaNumero == null ? '—' : String(p.rotaNumero),
        p.perfil || '—',
        p.cor || '—',
        dataBr(p.prazo),
        num(p.m2),
        num(p.bobinaKg),
        p.parte && p.aReceberNoDia === 0 && p.aReceber > 0 ? 'na última parte' : p.aReceberNoDia > 0 ? moeda(p.aReceberNoDia) : '—',
        observacoes(p),
      ],
      cor: p.foraDaCarteira ? '#b91c1c' : undefined,
    })),
    { celulas: ['', 'Total', '', '', '', '', '', '', num(dia.m2), num(dia.bobinaKg), moeda(dia.aReceber), ''], negrito: true, fundo: '#f6f8fc' },
  ]);

  titulo(doc, 'Capacidade por setor');
  tabela(doc, [
    { titulo: 'Setor', largura: 150 },
    { titulo: 'Dia', largura: 120 },
    { titulo: 'Programado (m)', largura: 100, direita: true },
    { titulo: 'Capacidade (m)', largura: 100, direita: true },
    { titulo: 'Ocupação', largura: 80, direita: true },
  ], SETORES.map(({ id, nome }): Linha => {
    const u = dia.setores[id];
    const quando = id === 'corte' || id === 'corteForro' ? dia.corte : id === 'logistica' ? dia.carrega : dia.dia;
    return { celulas: [nome, diaComNome(quando), num(u.m2), num(u.capacidade), `${num(u.ocupacao)}%`], cor: u.ocupacao > 100 ? '#b91c1c' : undefined };
  }));

  titulo(doc, `Material do dia (a bobina precisa estar no corte, ${diaComNome(dia.corte)})`);
  tabela(doc, [
    { titulo: 'Material', largura: 230 },
    { titulo: `Separar (com ${margem}% de segurança)`, largura: 160, direita: true },
    { titulo: 'Sem margem', largura: 160, direita: true },
  ], linhasDeMaterial(dia.materiaisComMargem, dia.materiais));
  doc.font('Helvetica').fontSize(7.5).fillColor(CINZA).text('Não desconta o estoque.', x, doc.y + 3);

  titulo(doc, `Para onde vai — cargas que saem ${diaComNome(dia.carrega)}`);
  const soma = (campo: (c: DiaProgramado['cargas'][number]) => number) => dia.cargas.reduce((t, c) => t + campo(c), 0);
  tabela(doc, [
    { titulo: 'Rota', largura: 105, quebra: true },
    { titulo: 'Paradas na ordem de entrega, com os pedidos', largura: 326, quebra: true },
    { titulo: 'Pedidos', largura: 42, direita: true },
    { titulo: 'Carga (kg)', largura: 55, direita: true },
    { titulo: 'Km', largura: 40, direita: true },
    { titulo: 'Diesel (l)', largura: 45, direita: true },
    { titulo: 'Diesel', largura: 70, direita: true },
    { titulo: 'A receber', largura: 78, direita: true },
  ], [
    ...dia.cargas.map((c): Linha => ({
      celulas: [
        `${c.rota}${c.km > 600 && c.kg < 2000 ? '\navaliar transportadora' : ''}`,
        [
          ...c.paradas.map((s, i) => `${i + 1}. ${s.cidade}: ${s.pedidos.join(', ')}`),
          ...(c.semCoordenada.length ? [`Sem localização: ${c.semCoordenada.join(', ')}`] : []),
        ].join('\n') || '—',
        String(c.pedidos),
        num(c.kg),
        num(c.km),
        num(c.litros),
        moeda(c.diesel),
        moeda(c.aReceber),
      ],
    })),
    {
      celulas: ['Total do dia', '', String(soma((c) => c.pedidos)), num(soma((c) => c.kg)), num(soma((c) => c.km)), num(soma((c) => c.litros)), moeda(soma((c) => c.diesel)), moeda(soma((c) => c.aReceber))],
      negrito: true,
      fundo: '#f6f8fc',
    },
  ]);
  doc.font('Helvetica').fontSize(7.5).fillColor(CINZA).text(
    `Logística estimada: distância em linha reta × ${num(programacao.logistica.fatorDeEstrada, 1)}; diesel a ${moeda(programacao.logistica.precoDiesel)}/l e ${num(programacao.logistica.kmPorLitro, 1)} km/l. Pedágio não incluído.`,
    x,
    doc.y + 3,
    { width: larguraUtil },
  );

  if (semana.avisos.length) {
    titulo(doc, 'Avisos da semana');
    for (const aviso of semana.avisos) {
      doc.font('Helvetica').fontSize(8.5);
      const y = reservar(doc, doc.heightOfString(`• ${aviso}`, { width: larguraUtil }) + 3);
      doc.fillColor('#8a5a00').text(`• ${aviso}`, x, y, { width: larguraUtil });
      doc.y += 3;
    }
  }

  // Rodapé com a numeração (o documento precisa de bufferPages). A margem inferior sai de cena para o texto não criar página.
  const paginas = doc.bufferedPageRange();
  for (let i = paginas.start; i < paginas.start + paginas.count; i++) {
    doc.switchToPage(i);
    const margemInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor('#888')
      .text(`GFERRO · Programação de ${dataBr(dia.dia)} · página ${i + 1} de ${paginas.count}`, x, doc.page.height - margemInferior - 8, { width: larguraUtil, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margemInferior;
  }
}

// Dashboard > Ordem de Serviço: tipos e regras puras, usados pela tela e pelo servidor (ver ordemServico.ts na raiz).
// A API do Nomus cria a ordem, mas não a liga ao pedido nem gera os empenhos; por isso o pedido, o cliente e o
// material vão escritos nas "Informações adicionais do produto".

export interface MaterialOS { codigo: string; descricao: string; unidade: string; porUnidade: number }

export interface ItemOS {
  idItem: number;
  item: string; // "00010"
  produto: string;
  quantidade: string; // como o Nomus manda ("47,45")
  unidade: string;
  entrega: string; // dd/mm/aaaa
  medidas: string;
  /** Motivo de não dar para criar a ordem (ex.: produto sem roteiro), ou null. */
  bloqueio: string | null;
  /** Etapas obrigatórias que o roteiro do Nomus não tem ("expedição", "logística"). */
  etapasFaltando: string[];
  materiais: MaterialOS[];
  /** Componentes "opcionais" da lista: as cores de tinta, uma é escolhida por pedido. */
  opcoes: MaterialOS[];
  jaCriadas: string[];
}

export interface PedidoOS {
  codigo: string; // "PD 02138"
  cliente: string;
  cidade: string;
  aReceber: number;
  itens: ItemOS[];
  /** Quando não deu para conferir no Nomus as ordens que o pedido já tem. */
  aviso: string | null;
}

export type StatusRegistro = 'enviando' | 'criada' | 'erro' | 'incerta';

export interface RegistroOS {
  id: string;
  em: string; // ISO
  por: string;
  email: string;
  pedido: string;
  idPedido: number;
  idItem: number;
  item: string;
  cliente: string;
  produto: string;
  quantidade: string;
  unidade: string;
  entrega: string;
  nomeOrdem: string;
  idOrdem: number | null;
  status: StatusRegistro;
  erro: string | null;
  texto: string;
}

export interface TintaEscolhida { codigo: string; lados: 1 | 2 }

/** Número do Nomus ("1.234,5") ou número comum. */
export function numeroNomus(valor: unknown): number {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
  const n = Number(String(valor ?? '').trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const quantidadeBr = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Palavras comparáveis: sem acento, no singular e no masculino ("BRANCAS" = "BRANCO", "FOSCA" = "FOSCO"). */
const palavras = (t: string) => semAcento(t).split(/[^A-Z]+/).filter(Boolean)
  .map((p) => p.replace(/^(PRET|BRANC|AMAREL|VERMELH|FOSC|CLAR|ESCUR)[AO]S?$/, '$1O').replace(/^(CERAMICA|VERDE|BRILHANTE|GRAFITE|BEGE)S$/, '$1').replace(/^MARRON$/, 'MARROM').replace(/^BRILHO$/, 'BRILHANTE'));

/**
 * Tinta que o texto do pedido pede ("PRETO FOSCO 2 LADOS"). Só sugere quando uma opção ganha sozinha: com duas cores
 * no texto, ou nenhuma, quem escolhe é a pessoa na tela.
 */
export function sugerirTinta(texto: string, opcoes: MaterialOS[], produto = ''): TintaEscolhida | null {
  const doTexto = new Set(palavras(texto));
  const pontuadas = opcoes.map((o) => {
    // "TINTA PRETO FOSCO - RAL - 9005 = PFN 001": só o nome da cor, antes do primeiro traço.
    const [cor, ...resto] = palavras(o.descricao.split(' - ')[0]).filter((p) => !['TINTA', 'RAL', 'M'].includes(p));
    return { o, pontos: cor && doTexto.has(cor) ? 10 + resto.filter((p) => doTexto.has(p)).length : 0 };
  }).filter((x) => x.pontos > 0).sort((a, b) => b.pontos - a.pontos);
  if (!pontuadas.length || (pontuadas[1] && pontuadas[1].pontos === pontuadas[0].pontos)) return null;
  const coresCitadas = new Set([...doTexto].filter((p) => ['PRETO', 'BRANCO', 'VERDE', 'CERAMICA', 'CINZA', 'BEGE', 'AZUL', 'AMARELO', 'VERMELHO', 'LARANJA', 'GRAFITE'].includes(p)));
  if (coresCitadas.size > 1) return null;
  const lados = /\b(2|DOIS|DUAS|AMBOS)\s*(OS\s+)?(LADOS|FACES)\b/.test(semAcento(`${texto} ${produto}`)) ? 2 : 1;
  return { codigo: pontuadas[0].o.codigo, lados };
}

/**
 * Telha simples é uma chapa só: isolante, cola e forro que venham do cadastro do produto no Nomus não entram na ordem.
 * Na amadeirada a chapa é a bobina amadeirada, embora o cadastro traga a galvalume natural.
 */
export function materiaisDoProdutoNaOrdem(produto: string, materiais: MaterialOS[]): MaterialOS[] {
  if (!/^\s*TELHA\s+SIMPLES\b/.test(semAcento(produto))) return materiais;
  const chapas = materiais.filter((m) => !/^\s*(EPS|PIR|PLACA|ISOPOR|COLA|FORRO)\b/.test(semAcento(m.descricao)));
  if (!/AMADEIRAD/.test(semAcento(produto))) return chapas;
  return chapas.map((m) => (/^\s*BOBINA GALVALUME NATURAL\b/.test(semAcento(m.descricao)) ? { ...m, codigo: 'MP 00025', descricao: 'BOBINA AMADEIRADA' } : m));
}

/** Linhas de material para a quantidade do item. A tinta conta uma vez por lado pintado. */
export function materiaisDoItem(item: Pick<ItemOS, 'quantidade' | 'materiais' | 'opcoes'>, tintas: TintaEscolhida[]): string[] {
  const quantidade = numeroNomus(item.quantidade);
  const linha = (m: MaterialOS, vezes: number) => `${m.descricao.replace(/\s+/g, ' ').trim()}: ${quantidadeBr(m.porUnidade * quantidade * vezes)} ${m.unidade}`.trim();
  return [
    ...item.materiais.map((m) => linha(m, 1)),
    ...tintas.flatMap((t) => item.opcoes.filter((o) => o.codigo === t.codigo).map((o) => linha(o, t.lados))),
  ];
}

export function montarTexto(pedido: Pick<PedidoOS, 'codigo' | 'cliente' | 'cidade' | 'aReceber'>, item: ItemOS, tintas: TintaEscolhida[]): string {
  const material = materiaisDoItem(item, tintas);
  return [
    ...(item.medidas.trim() ? [item.medidas.replace(/\r?\n/g, '\r\n').trim(), ''] : []),
    `PEDIDO: ${pedido.codigo}`,
    `CLIENTE: ${pedido.cliente || '—'}`,
    `CIDADE: ${pedido.cidade || '—'}`,
    `ENTREGA: ${item.entrega || '—'}`,
    `A RECEBER: ${pedido.aReceber.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ')}`,
    ...(material.length ? ['', 'MATERIAL:', ...material] : []),
  ].join('\r\n');
}

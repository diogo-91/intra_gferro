// Comissões das lojas como estão nas planilhas de cada loja (Dashboard > Financeiro > Comissões > Planilhas das lojas).
// O banco local (data/comissoes-banco) gera o arquivo comissoes-lojas.json; um administrador o envia pela tela.
// Aqui ficam o formato, a conferência do arquivo e as somas, usadas pelo servidor e pela tela.

export interface PedidoDaPlanilha {
  loja: string;
  mes: string;
  vendedor: string;
  data: string | null;
  pedido: string;
  venda: number;
  recebido: number;
  parafusosUn: number;
  parafusosValor: number;
  frete: number;
  comissaoFrete: number;
  termo: string;
  /** Comissão do próprio pedido, que algumas lojas lançam à direita (3% sobre a venda). */
  comissaoPedido: number;
}

/** O fechamento de um vendedor numa loja num mês, com os valores como estão nas células da planilha. */
export interface VendedorNoMes {
  loja: string;
  mes: string;
  vendedor: string;
  taxa: number | null;
  vendas: number;
  recebido: number;
  /** A linha "COMISSÃO" do vendedor; null quando a planilha não tem a linha. */
  comissao: number | null;
  comissaoFrete: number;
  /** Outros valores escritos na própria linha "COMISSÃO". */
  outros: number[];
}

export interface AvisoDaPlanilha {
  loja: string;
  mes: string | null;
  linha: number | null;
  pedido: string;
  tipo: string;
  detalhe: string;
}

export interface DadosComissoesLojas {
  versao: 1;
  geradoEm: string;
  lojas: Array<{ id: string; nome: string }>;
  vendedores: VendedorNoMes[];
  pedidos: PedidoDaPlanilha[];
  avisos: AvisoDaPlanilha[];
}

export interface LinhaVendedor {
  loja: string;
  vendedor: string;
  pedidos: PedidoDaPlanilha[];
  vendas: number;
  recebido: number;
  taxa: number | null;
  comissao: number | null;
  comissaoFrete: number;
  outros: number;
  porPedido: number;
}

const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const somar = <T>(itens: T[], campo: (x: T) => number) => centavos(itens.reduce((s, x) => s + campo(x), 0));

export class ArquivoInvalido extends Error {}

/** Confere o arquivo enviado e devolve só os campos conhecidos. */
export function validarDados(bruto: unknown): DadosComissoesLojas {
  const falha = (motivo: string): never => { throw new ArquivoInvalido(`Arquivo de comissões inválido: ${motivo}.`); };
  const objeto = (v: unknown, onde: string) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : falha(`${onde} não é um registro`));
  const lista = (v: unknown, onde: string, limite: number) => (Array.isArray(v) && v.length <= limite ? v : falha(`${onde} ausente ou grande demais`));
  const texto = (v: unknown, onde: string) => (typeof v === 'string' && v.length <= 600 ? v : falha(`texto inválido em ${onde}`));
  const numero = (v: unknown, onde: string) => (typeof v === 'number' && Number.isFinite(v) ? v : falha(`número inválido em ${onde}`));
  const mes = (v: unknown, onde: string) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : falha(`mês inválido em ${onde}`));

  const raiz = objeto(bruto, 'o conteúdo');
  if (raiz.versao !== 1) falha('não é o arquivo comissoes-lojas.json gerado pelo banco local');
  const lojas = lista(raiz.lojas, 'lojas', 50).map((v) => { const l = objeto(v, 'loja'); return { id: texto(l.id, 'loja'), nome: texto(l.nome, 'loja') }; });
  const vendedores = lista(raiz.vendedores, 'vendedores', 20000).map((v): VendedorNoMes => {
    const x = objeto(v, 'vendedor');
    return {
      loja: texto(x.loja, 'vendedor'), mes: mes(x.mes, 'vendedor'), vendedor: texto(x.vendedor, 'vendedor'),
      taxa: x.taxa === null ? null : numero(x.taxa, 'taxa'),
      vendas: numero(x.vendas, 'vendas'), recebido: numero(x.recebido, 'recebido'),
      comissao: x.comissao === null ? null : numero(x.comissao, 'comissão'),
      comissaoFrete: numero(x.comissaoFrete, 'comissão de frete'),
      outros: lista(x.outros, 'outros valores', 20).map((n) => numero(n, 'outros valores')),
    };
  });
  const pedidos = lista(raiz.pedidos, 'pedidos', 100000).map((v): PedidoDaPlanilha => {
    const x = objeto(v, 'pedido');
    return {
      loja: texto(x.loja, 'pedido'), mes: mes(x.mes, 'pedido'), vendedor: texto(x.vendedor, 'pedido'),
      data: x.data === null ? null : texto(x.data, 'data'), pedido: texto(x.pedido, 'pedido'),
      venda: numero(x.venda, 'venda'), recebido: numero(x.recebido, 'recebido'), parafusosUn: numero(x.parafusosUn, 'parafusos'),
      parafusosValor: numero(x.parafusosValor, 'parafusos'), frete: numero(x.frete, 'frete'), comissaoFrete: numero(x.comissaoFrete, 'comissão de frete'), termo: texto(x.termo, 'termo'),
      comissaoPedido: numero(x.comissaoPedido, 'comissão do pedido'),
    };
  });
  if (!pedidos.length) falha('não há nenhum pedido');
  const avisos = lista(raiz.avisos, 'avisos', 20000).map((v): AvisoDaPlanilha => {
    const x = objeto(v, 'aviso');
    return {
      loja: texto(x.loja, 'aviso'), mes: x.mes === null ? null : mes(x.mes, 'aviso'), linha: x.linha === null ? null : numero(x.linha, 'linha'),
      pedido: texto(x.pedido, 'aviso'), tipo: texto(x.tipo, 'aviso'), detalhe: texto(x.detalhe, 'aviso'),
    };
  });
  return { versao: 1, geradoEm: texto(raiz.geradoEm, 'data de geração'), lojas, vendedores, pedidos, avisos };
}

export function mesesComDados(dados: DadosComissoesLojas): string[] {
  return [...new Set(dados.pedidos.map((p) => p.mes))].sort();
}

/** Uma linha por vendedor da loja no mês, com os números da planilha; blocos vazios ficam de fora. */
export function resumoDoMes(dados: DadosComissoesLojas, mes: string): LinhaVendedor[] {
  const chave = (x: { loja: string; vendedor: string }) => `${x.loja}|${x.vendedor}`;
  const pedidos = new Map<string, PedidoDaPlanilha[]>();
  for (const p of dados.pedidos) {
    if (p.mes !== mes) continue;
    const doVendedor = pedidos.get(chave(p));
    if (doVendedor) doVendedor.push(p); else pedidos.set(chave(p), [p]);
  }
  return dados.vendedores
    .filter((v) => v.mes === mes && (pedidos.has(chave(v)) || !!v.comissao))
    .map((v): LinhaVendedor => {
      const doVendedor = pedidos.get(chave(v)) ?? [];
      return {
        loja: v.loja, vendedor: v.vendedor, pedidos: doVendedor, vendas: v.vendas, recebido: v.recebido, taxa: v.taxa, comissao: v.comissao,
        comissaoFrete: v.comissaoFrete, outros: somar(v.outros, (n) => n), porPedido: somar(doVendedor, (p) => p.comissaoPedido),
      };
    })
    .sort((a, b) => b.vendas - a.vendas);
}

export function somarLinhas(linhas: LinhaVendedor[]) {
  return {
    pedidos: linhas.reduce((s, l) => s + l.pedidos.length, 0),
    vendas: somar(linhas, (l) => l.vendas),
    recebido: somar(linhas, (l) => l.recebido),
    comissao: somar(linhas, (l) => l.comissao ?? 0),
    comissaoFrete: somar(linhas, (l) => l.comissaoFrete),
    outros: somar(linhas, (l) => l.outros),
    porPedido: somar(linhas, (l) => l.porPedido),
  };
}

// Integração com o Nomus ERP para o Ranking de Vendedores e pro Painel Financeiro.
// Segue a documentação oficial da API (Nomus ERP.postman_collection.json):
// - GET /pedidos: cada pedido já traz "valorTotal" pronto no cabeçalho
//   (string em formato BR, ex.: "32.468,04") — não precisa recalcular pelos itens.
// - O período do Dashboard de Vendas usa a data de emissão do pedido. Entram
//   somente pedidos totalmente processados: todos os itens precisam estar no
//   status 2 (Liberado) ou 4 (Atendido Totalmente), podendo misturar os dois
//   entre si (ver STATUS_ITENS_CONSIDERADOS_NAS_VENDAS).
// - Paginação: parâmetro "pagina", 50 registros por página.
// - GET /vendedores: cada vendedor tem "id" e "nome".
// - GET /contasReceber e /contasPagar: mesmo formato de registro pros dois —
//   "saldoReceber"/"valorReceber" vêm negativos em contas a pagar, mas
//   "valorRecebido" já vem positivo dos dois lados. "status" é booleano
//   (true = já baixada/quitada); ?query=status=false filtra só as em aberto.
// - Fluxo de caixa real (quanto entrou/saiu de fato) usa "dataBaixa" +
//   "valorRecebido" DIRETO em /contasReceber e /contasPagar — NÃO os
//   endpoints /recebimentos e /pagamentos. Testando com dado real da GFERRO,
//   esses dois endpoints ficaram bem abaixo do valor realmente liquidado (o
//   Nomus baixa boleto/PIX por conciliação automática direto na conta, sem
//   sempre criar um registro de recebimento/pagamento avulso).
// - O Nomus NÃO expõe saldo de conta bancária (só o cadastro da conta) nem
//   um DRE/EBITDA pronto — por isso o Painel Financeiro deriva só o que dá
//   pra calcular com precisão a partir desses endpoints.

import type { ContaReceber, ContaPagar, ContaConcluida, DreConta, DreFinanceira, DreLinha, FluxoCaixaMes, ResumoFinanceiro } from './src/types';
import { aplicarReprogramacoes } from './reprogramacoes';
import { CLASSIFICACOES_FINANCEIRAS, GRUPOS_CLASSIFICACAO_FINANCEIRA, nomeClassificacaoFinanceira, grupoDaClassificacao, grupoDaClassificacaoPorNome } from './src/data/classificacoesFinanceiras';
import { LOJAS, lojaDoVendedor, nomeCanonicoDoVendedor } from './src/data/vendedorLoja';
import {
  ATUALIZADO_EM_FECHAMENTO_AGOSTO_2026,
  FECHAMENTO_VENDAS_AGOSTO_2026,
  TOTAIS_FECHAMENTO_VENDAS_AGOSTO_2026,
  periodoEhFechamentoAgosto2026,
} from './src/data/fechamentoVendasAgosto2026';
import { obterMetasMensais } from './metasVendas';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';

// Cache em disco (além do cache em memória) — sem isso, todo restart do
// servidor (deploy, correção de código) apaga tudo e a tela fica sem
// nenhum dado até reaquecer de novo (10-15+ min nessa GFERRO). Com o
// arquivo, o servidor sobe já com o último dado bom conhecido e decide a
// "atualização em segundo plano" a partir do atualizadoEm salvo, do mesmo
// jeito que já faz em memória — só que sobrevive ao processo reiniciar.
const PASTA_CACHE_DISCO = path.join(process.cwd(), 'data');
const ARQUIVO_CACHE_RESUMOS = path.join(PASTA_CACHE_DISCO, 'financeiro-cache-resumos.json');
const ARQUIVO_CACHE_DRE = path.join(PASTA_CACHE_DISCO, 'financeiro-cache-dre.json');

function carregarCacheResumosDoDisco(): Map<string, CacheResumoFinanceiro> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_RESUMOS, 'utf-8')) as Record<string, CacheResumoFinanceiro>;
    return new Map(Object.entries(objeto));
  } catch {
    return new Map();
  }
}

function persistirCacheResumosNoDisco(mapa: Map<string, CacheResumoFinanceiro>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_RESUMOS, JSON.stringify(Object.fromEntries(mapa), null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache de resumos financeiros no disco:', err);
  }
}

interface CacheDreFinanceira {
  atualizadoEm: number;
  dre: DreFinanceira;
}

function carregarCacheDreDoDisco(): Map<string, CacheDreFinanceira> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_DRE, 'utf-8')) as Record<string, CacheDreFinanceira>;
    return new Map(Object.entries(objeto));
  } catch {
    return new Map();
  }
}

function persistirCacheDreNoDisco(mapa: Map<string, CacheDreFinanceira>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_DRE, JSON.stringify(Object.fromEntries(mapa), null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache da DRE no disco:', err);
  }
}

const PAGE_SIZE = 50;
const MAX_PAGES = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 5;
const CACHE_TTL_MS = 3 * 60 * 1000; // mesmo padrão dos projetos irmãos (Gferro/Apontamento)

// Unidade "METRO QUADRADO" (símbolo "M2") no cadastro de Unidades de Medida do Nomus.
export const ID_UNIDADE_METRO_QUADRADO = 14;

// Essa instância do Nomus é COMPARTILHADA por mais de uma empresa (confirmado
// testando a API real: registros com idEmpresa=1/"Constelha" aparecem
// misturados com idEmpresa=3/"GFERRO" em contasReceber, contasPagar,
// recebimentos e pagamentos — até 67% de contaminação em contasReceber
// aberto). TODA consulta financeira precisa filtrar por essa empresa,
// senão os totais somam dinheiro de duas empresas diferentes.
const ID_EMPRESA_GFERRO = 3;

function comFiltroEmpresa(query?: string): string {
  const filtro = `idEmpresa=${ID_EMPRESA_GFERRO}`;
  return query ? `${query};${filtro}` : filtro;
}

export type Periodo = 'dia' | 'semana' | 'mes';

export interface IntervaloVendas {
  inicio: string; // AAAA-MM-DD
  fim: string; // AAAA-MM-DD
}

interface ItemPedido {
  id?: number;
  idProduto?: number;
  status?: number;
  item?: string;
  dataEntrega?: string;
  observacoes?: string;
  informacoesAdicionaisProduto?: string;
  quantidade?: string | number;
  valorUnitario?: string | number;
  valorDesconto?: string | number;
  percentualDesconto?: string | number;
  valorAcrescimo?: string | number;
  percentualAcrescimo?: string | number;
  idUnidadeMedida?: number;
}

interface Pedido {
  id: number;
  codigoPedido?: string;
  idEmpresa?: number;
  idPessoaCliente?: number;
  dataEmissao?: string;
  dataModificacao?: string;
  idPessoaVendedor?: number;
  valorTotal?: string | number;
  valorTotalFrete?: string | number;
  valorTotalOutrasDespesasAcessorias?: string | number;
  observacoes?: string;
  observacoesInternas?: string;
  dataEntregaPadrao?: string;
  parcelas?: Array<{ observacao?: string; valorParcela?: string | number; idFormaPagamento?: number }>;
  itensPedido?: ItemPedido[];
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

interface Vendedor {
  id: number;
  nome?: string;
}

interface Produto {
  id: number;
  descricao?: string;
}

interface UnidadeMedida {
  id: number;
  simbolo?: string;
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
  percentualIndicado?: number | null;
  comissaoVendas?: number | null;
  comissaoFretes?: number | null;
  pedidosCodigos?: string[];
  observacao?: string;
  fechamentoOficial?: boolean;
}

export interface ProdutoRanking {
  nome: string;
  valorTotal: number;
  quantidade: number;
  unidade: string;
}

export interface ResumoVendas {
  totalVendas: number;
  totalValorParafusos: number;
  totalFrete: number;
  valorRecebidoPedidos: number;
  valorPendentePedidos: number;
  financeiroPedidosCarregando: boolean;
  totalPedidos: number;
  totalMetrosQuadrados: number;
  vendedoresAtivos: number;
  /** Todos os produtos distintos vendidos no período, ordenados por valor desc. */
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

function rankingDoFechamentoAgosto2026(): VendedorRanking[] {
  return FECHAMENTO_VENDAS_AGOSTO_2026
    .map((vendedor) => ({
      nome: vendedor.nome,
      pedidos: vendedor.pedidosCodigos.length,
      valorTotal: vendedor.valorTotal,
      metrosQuadrados: 0,
      pedidosParafusos: 0,
      quantidadeParafusos: vendedor.quantidadeParafusos,
      valorParafusos: vendedor.valorParafusos,
      pedidosComFrete: 0,
      valorFrete: vendedor.valorFrete,
      ticketMedio: vendedor.pedidosCodigos.length > 0
        ? vendedor.valorTotal / vendedor.pedidosCodigos.length
        : 0,
      valorRecebido: vendedor.valorRecebido,
      percentualIndicado: vendedor.percentualIndicado,
      comissaoVendas: vendedor.comissaoVendas,
      comissaoFretes: vendedor.comissaoFretes,
      pedidosCodigos: [...vendedor.pedidosCodigos],
      observacao: vendedor.observacao,
      fechamentoOficial: true,
    }))
    .sort((a, b) => b.valorTotal - a.valorTotal || a.nome.localeCompare(b.nome));
}

function resumoDoFechamentoAgosto2026(lojaId?: string): ResumoVendas {
  const vendedores = lojaId
    ? FECHAMENTO_VENDAS_AGOSTO_2026.filter((vendedor) => lojaDoVendedor(vendedor.nome) === lojaId)
    : FECHAMENTO_VENDAS_AGOSTO_2026;
  const somar = (campo: 'valorTotal' | 'valorRecebido' | 'valorParafusos' | 'valorFrete' | 'quantidadeParafusos') =>
    vendedores.reduce((total, vendedor) => total + vendedor[campo], 0);
  const totalVendas = lojaId ? somar('valorTotal') : TOTAIS_FECHAMENTO_VENDAS_AGOSTO_2026.totalVendas;
  const valorRecebidoPedidos = lojaId ? somar('valorRecebido') : TOTAIS_FECHAMENTO_VENDAS_AGOSTO_2026.valorRecebido;
  const totalValorParafusos = somar('valorParafusos');
  const quantidadeParafusos = somar('quantidadeParafusos');

  return {
    totalVendas,
    totalValorParafusos,
    totalFrete: somar('valorFrete'),
    valorRecebidoPedidos,
    valorPendentePedidos: Math.max(0, totalVendas - valorRecebidoPedidos),
    financeiroPedidosCarregando: false,
    totalPedidos: vendedores.reduce((total, vendedor) => total + vendedor.pedidosCodigos.length, 0),
    totalMetrosQuadrados: 0,
    vendedoresAtivos: lojaId
      ? vendedores.filter((vendedor) => vendedor.pedidosCodigos.length > 0).length
      : TOTAIS_FECHAMENTO_VENDAS_AGOSTO_2026.vendedoresAtivos,
    produtos: quantidadeParafusos > 0 ? [{
      nome: 'Parafusos — fechamento oficial',
      valorTotal: totalValorParafusos,
      quantidade: quantidadeParafusos,
      unidade: 'unidades',
    }] : [],
    atualizadoEm: ATUALIZADO_EM_FECHAMENTO_AGOSTO_2026,
    fechamentoOficial: true,
  };
}

function getConfig() {
  const baseUrl = (process.env.NOMUS_BASE_URL || '').replace(/\/+$/, '');
  const apiKey = process.env.NOMUS_API_KEY || '';
  return { baseUrl, apiKey };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Números vêm da API em formato BR (ex.: "32.468,04" ou "1,2").
function parseNum(valor: unknown): number {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') return valor;
  let s = String(valor).trim();
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

// O cabeçalho do pedido já tem "valorTotal" pronto (usado no ranking de
// vendedores), mas isso não é aberto por produto — pra "vendas por produto"
// é preciso calcular o valor de cada item (quantidade x valorUnitario, com
// desconto antes do acréscimo), igual ao script pedidos_abertos_por_vendedor.py.
function valorEstimadoItem(it: ItemPedido): number {
  let bruto = parseNum(it.quantidade) * parseNum(it.valorUnitario);

  if (it.valorDesconto !== undefined && it.valorDesconto !== null && it.valorDesconto !== '') {
    bruto -= parseNum(it.valorDesconto);
  } else if (it.percentualDesconto !== undefined && it.percentualDesconto !== null && it.percentualDesconto !== '') {
    bruto -= (bruto * parseNum(it.percentualDesconto)) / 100;
  }

  if (it.valorAcrescimo !== undefined && it.valorAcrescimo !== null && it.valorAcrescimo !== '') {
    bruto += parseNum(it.valorAcrescimo);
  } else if (it.percentualAcrescimo !== undefined && it.percentualAcrescimo !== null && it.percentualAcrescimo !== '') {
    bruto += (bruto * parseNum(it.percentualAcrescimo)) / 100;
  }

  return bruto;
}

function metrosQuadradosPedido(pedido: Pedido): number {
  return (pedido.itensPedido || [])
    .filter((it) => it.idUnidadeMedida === ID_UNIDADE_METRO_QUADRADO)
    .reduce((soma, it) => soma + parseNum(it.quantidade), 0);
}

// Serializa TODA chamada HTTP ao Nomus feita por este app — mesmo entre
// buscas de meses/dicionário diferentes rodando "ao mesmo tempo" (ex.: duas
// abas pedindo meses distintos). Confirmado na prática: essa instância
// (compartilhada com outros apps da GFERRO, ver .env) devolve 400 esporádico
// sob QUALQUER carga concorrente vinda daqui, não só dentro da mesma
// varredura — por isso a fila é global, não por-requisição.
let filaNomus: Promise<unknown> = Promise.resolve();

function serializarNomus<T>(tarefa: () => Promise<T>): Promise<T> {
  const resultado = filaNomus.then(tarefa, tarefa);
  filaNomus = resultado.then(
    () => undefined,
    () => undefined
  );
  return resultado;
}

async function fetchComRetry(url: string, apiKey: string): Promise<any> {
  return serializarNomus(() => fetchComRetryInterno(url, apiKey));
}

async function fetchComRetryInterno(url: string, apiKey: string): Promise<any> {
  let tentativa = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    let resp: Response;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      resp = await fetch(url, {
        headers: { Authorization: `Basic ${apiKey}`, Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (err) {
      tentativa += 1;
      if (tentativa > MAX_RETRIES) throw err;
      await sleep(Math.min(2 ** tentativa, 30) * 1000);
      continue;
    } finally {
      clearTimeout(timeoutId);
    }

    if (resp.status === 429) {
      let espera = 5;
      try {
        const body = await resp.json();
        espera = Number(body?.tempoAteLiberar) || 5;
      } catch {
        // sem corpo JSON, usa o padrão
      }
      console.log(`[nomus] 429 em ${url} — aguardando ${espera + 1}s`);
      await sleep((espera + 1) * 1000);
      continue;
    }

    if (resp.status === 401) {
      throw new Error('Credencial Nomus inválida (401). Confira NOMUS_API_KEY no .env.');
    }

    if (!resp.ok) {
      // Erros diferentes de 429/401 às vezes são só a instância engasgando sob
      // carga concorrente (visto na prática: 400 esporádico em paginação
      // pesada) — vale uma tentativa extra antes de desistir de vez.
      tentativa += 1;
      if (tentativa > MAX_RETRIES) {
        throw new Error(`Nomus respondeu ${resp.status} em ${url}`);
      }
      await sleep(Math.min(2 ** tentativa, 30) * 1000);
      continue;
    }

    return resp.json();
  }
}

async function coletarTudo<T>(endpoint: string, baseUrl: string, apiKey: string, query?: string): Promise<T[]> {
  return coletarPaginas<T>(endpoint, baseUrl, apiKey, query, MAX_PAGES);
}

// Só as primeiras `maxPaginas` — pra usos de AMOSTRA (ex.: dicionário de
// classificações), onde uma amostra representativa já basta e não vale a
// pena pagar o custo de esgotar todas as páginas do período inteiro.
async function coletarPaginas<T>(
  endpoint: string,
  baseUrl: string,
  apiKey: string,
  query: string | undefined,
  maxPaginas: number
): Promise<T[]> {
  const inicio = Date.now();
  const registros: T[] = [];
  let pagina = 1;
  while (pagina <= maxPaginas) {
    const params = new URLSearchParams({ pagina: String(pagina) });
    if (query) params.set('query', query);
    const url = `${baseUrl}/${endpoint}?${params.toString()}`;
    const lote = await fetchComRetry(url, apiKey);
    console.log(
      `[nomus] ${endpoint} pagina ${pagina}: +${Array.isArray(lote) ? lote.length : 0} (total ${registros.length + (Array.isArray(lote) ? lote.length : 0)}) — ${((Date.now() - inicio) / 1000).toFixed(1)}s decorridos`
    );
    if (!Array.isArray(lote) || lote.length === 0) break;
    registros.push(...(lote as T[]));
    if (lote.length < PAGE_SIZE) break;
    pagina += 1;
  }
  return registros;
}

// Formato exigido pela API para filtro de data: yyyy-mm-ddTHH:mm:ss (sem timezone).
function formatarDataNomus(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

// "AAAA-MM" -> Date do dia 1 daquele mês (hora local). undefined se formato inválido.
function parseMesReferencia(mes: string): Date | undefined {
  const [anoStr, mesStr] = mes.split('-');
  const ano = Number(anoStr);
  const mesIndex = Number(mesStr) - 1;
  if (Number.isInteger(ano) && Number.isInteger(mesIndex) && mesIndex >= 0 && mesIndex <= 11) {
    return new Date(ano, mesIndex, 1);
  }
  return undefined;
}

// O período de vendas é definido pela data de emissão do pedido.
// Os limites usam ">"/"<" estritos um dia fora do intervalo para incluir as bordas.
// mesReferencia (só usado quando periodo === 'mes') seleciona um mês específico
// no passado (ex.: Julho) em vez do mês corrente.
function periodoParaQuery(periodo: Periodo, mesReferencia?: Date, intervalo?: IntervaloVendas): string {
  const hoje = new Date();
  const hojeInicioDoDia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());

  let inicioDoPeriodo: Date;
  let fimDoPeriodo = hojeInicioDoDia;

  if (intervalo) {
    const [anoInicio, mesInicio, diaInicio] = intervalo.inicio.split('-').map(Number);
    const [anoFim, mesFim, diaFim] = intervalo.fim.split('-').map(Number);
    inicioDoPeriodo = new Date(anoInicio, mesInicio - 1, diaInicio);
    fimDoPeriodo = new Date(anoFim, mesFim - 1, diaFim);
  } else if (periodo === 'dia') {
    inicioDoPeriodo = hojeInicioDoDia;
  } else if (periodo === 'semana') {
    inicioDoPeriodo = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - hoje.getDay());
  } else if (mesReferencia) {
    inicioDoPeriodo = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth(), 1);
    const fimDoMesSelecionado = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth() + 1, 0);
    fimDoPeriodo = fimDoMesSelecionado > hojeInicioDoDia ? hojeInicioDoDia : fimDoMesSelecionado;
  } else {
    inicioDoPeriodo = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  }

  const antesDoInicio = new Date(inicioDoPeriodo);
  antesDoInicio.setDate(antesDoInicio.getDate() - 1);
  antesDoInicio.setHours(23, 59, 59, 0);

  const depoisDoFim = new Date(fimDoPeriodo);
  depoisDoFim.setDate(depoisDoFim.getDate() + 1);
  depoisDoFim.setHours(0, 0, 0, 0);

  return `dataEmissao>${formatarDataNomus(antesDoInicio)};dataEmissao<${formatarDataNomus(depoisDoFim)}`;
}

interface CacheVendedores {
  atualizadoEm: number;
  vendedores: Vendedor[];
}

interface CachePedidos {
  atualizadoEm: number;
  pedidos: Pedido[];
}

// Cache em disco pro mesmo padrão do financeiro (ver ARQUIVO_CACHE_RESUMOS
// acima): sem isso, todo restart do servidor apagava vendedores/unidades/
// pedidos e o painel de vendas ficava sem NENHUM dado até reaquecer de novo
// (minutos, essa instância do Nomus é lenta/rate-limitada). Com o arquivo, o
// servidor sobe já servindo o último dado bom conhecido (na hora, sem esperar
// o Nomus) e decide sozinho, pelo atualizadoEm salvo, se dispara ou não uma
// atualização em segundo plano — mesma lógica de "stale-while-revalidate" que
// já existia em memória (ver `cacheado ?? await emAndamento` abaixo), só que
// agora ela sobrevive ao processo reiniciar.
const ARQUIVO_CACHE_VENDEDORES = path.join(PASTA_CACHE_DISCO, 'vendas-cache-vendedores.json');
const ARQUIVO_CACHE_UNIDADES = path.join(PASTA_CACHE_DISCO, 'vendas-cache-unidades.json');
// Pedidos e financeiro são snapshots brutos da API e continuam reutilizáveis.
// O resumo é derivado; sua versão muda para impedir o reaproveitamento de
// totais calculados pela regra comercial anterior.
const ARQUIVO_CACHE_PEDIDOS = path.join(PASTA_CACHE_DISCO, 'vendas-emissao-somente-liberados-cache-pedidos-v5.json');
const ARQUIVO_CACHE_FINANCEIRO_PEDIDOS = path.join(PASTA_CACHE_DISCO, 'vendas-emissao-somente-liberados-cache-financeiro-v5.json');
const ARQUIVO_CACHE_RESUMOS_VENDAS = path.join(PASTA_CACHE_DISCO, 'vendas-emissao-somente-liberados-cache-resumos-v7.json');

// "dia"/"semana"/"mes" (mês corrente) são períodos RELATIVOS a hoje — um cache
// salvo ontem (ou na semana/mês passado) mostraria dado errado rotulado como
// "hoje" se o servidor ficou fora do ar até virar o dia/semana/mês. Só
// "mes:AAAA-MM" (mês específico, ex.: Julho) é um período absoluto e fixo no
// passado, então esse pode ficar em cache pra sempre até uma atualização real.
function chaveAindaRelevante(chave: string, atualizadoEm: number): boolean {
  if (chave.startsWith('mes:')) return true;

  const dataCache = new Date(atualizadoEm);
  const hoje = new Date();
  if (chave === 'dia') {
    return dataCache.toDateString() === hoje.toDateString();
  }
  if (chave === 'semana') {
    const inicioSemana = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - hoje.getDay());
    return dataCache >= inicioSemana;
  }
  if (chave === 'mes') {
    return dataCache.getFullYear() === hoje.getFullYear() && dataCache.getMonth() === hoje.getMonth();
  }
  return true;
}

function carregarCacheVendedoresDoDisco(): CacheVendedores | null {
  try {
    return JSON.parse(readFileSync(ARQUIVO_CACHE_VENDEDORES, 'utf-8')) as CacheVendedores;
  } catch {
    return null;
  }
}

function persistirCacheVendedoresNoDisco(cache: CacheVendedores): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_VENDEDORES, JSON.stringify(cache, null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache de vendedores no disco:', err);
  }
}

function carregarCacheUnidadesDoDisco(): { atualizadoEm: number; mapa: Map<number, string> } | null {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_UNIDADES, 'utf-8')) as {
      atualizadoEm: number;
      entradas: [number, string][];
    };
    return { atualizadoEm: objeto.atualizadoEm, mapa: new Map(objeto.entradas) };
  } catch {
    return null;
  }
}

function persistirCacheUnidadesNoDisco(atualizadoEm: number, mapa: Map<number, string>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(
      ARQUIVO_CACHE_UNIDADES,
      JSON.stringify({ atualizadoEm, entradas: Array.from(mapa.entries()) }, null, 2),
      'utf-8'
    );
  } catch (err) {
    console.error('[nomus] falha ao persistir cache de unidades de medida no disco:', err);
  }
}

function carregarCachePedidosDoDisco(): Map<string, CachePedidos> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_PEDIDOS, 'utf-8')) as Record<string, CachePedidos>;
    const mapa = new Map(Object.entries(objeto));

    // Migração do formato antigo: até agosto/2026 o mês corrente era salvo
    // apenas como "mes". Ao adotar a chave canônica "mes:AAAA-MM", preserve
    // esse último dado bom para que o primeiro acesso após o deploy responda
    // imediatamente e faça a atualização do Nomus em segundo plano.
    const legadoMesAtual = mapa.get('mes');
    if (legadoMesAtual) {
      const data = new Date(legadoMesAtual.atualizadoEm);
      const chaveCanonica = `mes:${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
      const canonico = mapa.get(chaveCanonica);
      if (!canonico || canonico.atualizadoEm < legadoMesAtual.atualizadoEm) {
        mapa.set(chaveCanonica, legadoMesAtual);
      }
      mapa.delete('mes');
    }

    for (const [chave, valor] of mapa) {
      if (!chaveAindaRelevante(chave, valor.atualizadoEm)) mapa.delete(chave);
    }
    return mapa;
  } catch {
    return new Map();
  }
}

function persistirCachePedidosNoDisco(mapa: Map<string, CachePedidos>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_PEDIDOS, JSON.stringify(Object.fromEntries(mapa), null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache de pedidos de vendas no disco:', err);
  }
}

let cacheVendedores: CacheVendedores | null = carregarCacheVendedoresDoDisco();
let cacheVendedoresEmAndamento: Promise<CacheVendedores> | null = null;

// Chave inclui o mês quando um mês específico é selecionado (ex.: "mes:2026-07"),
// senão cai no período relativo puro ("dia"/"semana"/"mes" = mês corrente) —
// cada combinação fica em cache separado.
const cachePedidosPorPeriodo = carregarCachePedidosDoDisco();
const cachePedidosEmAndamento = new Map<string, Promise<CachePedidos>>();

interface FinanceiroPedidoRaw {
  id: number;
  descricaoLancamento?: string;
  saldoReceber?: string | number;
  valorReceber?: string | number;
  valorRecebido?: string | number;
}

interface CacheFinanceiroPedidos {
  atualizadoEm: number;
  contas: FinanceiroPedidoRaw[];
}

function carregarCacheFinanceiroPedidosDoDisco(): Map<string, CacheFinanceiroPedidos> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_FINANCEIRO_PEDIDOS, 'utf-8')) as Record<string, CacheFinanceiroPedidos>;
    const mapa = new Map(Object.entries(objeto));
    const legadoMesAtual = mapa.get('mes');
    if (legadoMesAtual) {
      const data = new Date(legadoMesAtual.atualizadoEm);
      const chaveCanonica = `mes:${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
      const canonico = mapa.get(chaveCanonica);
      if (!canonico || canonico.atualizadoEm < legadoMesAtual.atualizadoEm) {
        mapa.set(chaveCanonica, legadoMesAtual);
      }
      mapa.delete('mes');
    }
    return mapa;
  } catch {
    return new Map();
  }
}

function persistirCacheFinanceiroPedidosNoDisco(mapa: Map<string, CacheFinanceiroPedidos>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_FINANCEIRO_PEDIDOS, JSON.stringify(Object.fromEntries(mapa), null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache financeiro dos pedidos:', err);
  }
}

const cacheFinanceiroPedidosPorPeriodo = carregarCacheFinanceiroPedidosDoDisco();
const cacheFinanceiroPedidosEmAndamento = new Map<string, Promise<CacheFinanceiroPedidos>>();

interface CacheResumoVendas {
  geradoEm: number;
  resumo: ResumoVendas;
}

function carregarCacheResumosVendasDoDisco(): Map<string, CacheResumoVendas> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_RESUMOS_VENDAS, 'utf-8')) as Record<string, CacheResumoVendas>;
    return new Map(Object.entries(objeto).filter(([, item]) => item?.resumo?.atualizadoEm));
  } catch {
    return new Map();
  }
}

function persistirCacheResumosVendasNoDisco(mapa: Map<string, CacheResumoVendas>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    writeFileSync(ARQUIVO_CACHE_RESUMOS_VENDAS, JSON.stringify(Object.fromEntries(mapa), null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir os resumos de vendas:', err);
  }
}

const cacheResumosVendas = carregarCacheResumosVendasDoDisco();
const cacheResumosVendasEmAndamento = new Map<string, Promise<ResumoVendas>>();
const CACHE_RESUMO_VENDAS_TTL_MS = 15 * 1000;

function invalidarCacheResumosVendasDoPeriodo(chavePeriodo: string): void {
  for (const chave of cacheResumosVendas.keys()) {
    if (chave === `geral:${chavePeriodo}` || chave.endsWith(`:${chavePeriodo}`)) {
      cacheResumosVendas.delete(chave);
    }
  }
  persistirCacheResumosVendasNoDisco(cacheResumosVendas);
}

function chavePedidos(periodo: Periodo, mes?: string, intervalo?: IntervaloVendas): string {
  if (intervalo) return `intervalo:${intervalo.inicio}:${intervalo.fim}`;
  if (periodo !== 'mes') return periodo;

  // O mês corrente chegava por dois caminhos diferentes:
  // - seletor "Mês atual": chave "mes"
  // - seletor explícito de agosto: chave "mes:2026-08"
  // Isso criava dois caches para o mesmo intervalo e permitia que a tela
  // continuasse exibindo o registro antigo enquanto o outro era atualizado.
  // Canonicaliza ambos para uma única chave mensal.
  const hoje = new Date();
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  return `mes:${mes || mesAtual}`;
}

// No Nomus, o valor comercialmente tratado como "Fretes e Outros" pode vir
// dividido entre o campo de frete e o de outras despesas acessórias. A GFERRO
// usa os dois para registrar esse custo no pedido.
function valorFretesEOutrosPedido(pedido: Pedido): number {
  return parseNum(pedido.valorTotalFrete) + parseNum(pedido.valorTotalOutrasDespesasAcessorias);
}

async function getVendedores(): Promise<Vendedor[]> {
  const agora = Date.now();
  if (cacheVendedores && agora - cacheVendedores.atualizadoEm < CACHE_TTL_MS) {
    return unificarCadastrosDeVendedores(cacheVendedores.vendedores);
  }

  if (!cacheVendedoresEmAndamento) {
    const { baseUrl, apiKey } = getConfig();
    if (!baseUrl || !apiKey) {
      throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
    }
    cacheVendedoresEmAndamento = coletarTudo<Vendedor>('vendedores', baseUrl, apiKey)
      .then((vendedores) => {
        const novo = { atualizadoEm: Date.now(), vendedores };
        cacheVendedores = novo;
        persistirCacheVendedoresNoDisco(novo);
        return novo;
      })
      .finally(() => {
        cacheVendedoresEmAndamento = null;
      });
  }

  const resultado = cacheVendedores ?? (await cacheVendedoresEmAndamento);
  return unificarCadastrosDeVendedores(resultado.vendedores);
}

/** Vendedor com cadastro antigo e novo no Nomus passa a ter um nome só (ver nomeCanonicoDoVendedor): o ranking soma os dois. */
function unificarCadastrosDeVendedores(vendedores: Vendedor[]): Vendedor[] {
  return vendedores.map((vendedor) => {
    if (!vendedor.nome) return vendedor;
    const nome = nomeCanonicoDoVendedor(vendedor.nome);
    return nome === vendedor.nome ? vendedor : { ...vendedor, nome };
  });
}

let cacheUnidades: { atualizadoEm: number; mapa: Map<number, string> } | null = carregarCacheUnidadesDoDisco();
let cacheUnidadesEmAndamento: Promise<Map<number, string>> | null = null;

async function getUnidadesMedida(): Promise<Map<number, string>> {
  const agora = Date.now();
  if (cacheUnidades && agora - cacheUnidades.atualizadoEm < CACHE_TTL_MS) {
    return cacheUnidades.mapa;
  }

  if (!cacheUnidadesEmAndamento) {
    const { baseUrl, apiKey } = getConfig();
    if (!baseUrl || !apiKey) {
      throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
    }
    cacheUnidadesEmAndamento = coletarTudo<UnidadeMedida>('unidadesMedida', baseUrl, apiKey)
      .then((lista) => {
        const mapa = new Map(lista.map((u) => [u.id, u.simbolo || '']));
        const agoraAtualizado = Date.now();
        cacheUnidades = { atualizadoEm: agoraAtualizado, mapa };
        persistirCacheUnidadesNoDisco(agoraAtualizado, mapa);
        return mapa;
      })
      .finally(() => {
        cacheUnidadesEmAndamento = null;
      });
  }

  return cacheUnidades?.mapa ?? (await cacheUnidadesEmAndamento);
}

const ARQUIVO_CACHE_PRODUTOS = path.join(PASTA_CACHE_DISCO, 'vendas-cache-produtos.json');

function carregarCacheProdutosDoDisco(): Map<number, Produto | null> {
  try {
    const objeto = JSON.parse(readFileSync(ARQUIVO_CACHE_PRODUTOS, 'utf-8')) as Record<string, Produto>;
    return new Map(Object.entries(objeto).map(([id, produto]) => [Number(id), produto]));
  } catch {
    return new Map();
  }
}

// Só persiste os produtos resolvidos com sucesso — nunca os "null" (não
// encontrado/erro transitório), pra uma falha passageira do Nomus não virar
// um "produto inexistente" permanente sobrevivendo a um restart.
function persistirCacheProdutosNoDisco(mapa: Map<number, Produto | null>): void {
  try {
    mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
    const soValidos = Object.fromEntries(Array.from(mapa.entries()).filter((entrada) => entrada[1] !== null));
    writeFileSync(ARQUIVO_CACHE_PRODUTOS, JSON.stringify(soValidos, null, 2), 'utf-8');
  } catch (err) {
    console.error('[nomus] falha ao persistir cache de produtos no disco:', err);
  }
}

// Catálogo de produtos pode ser grande — em vez de baixar tudo (como
// vendedores), resolve só os produtos que aparecem nos pedidos do período,
// um por vez, com cache (mesmo padrão de nome_do_vendedor no script Python).
// Nome de produto praticamente nunca muda, então fica em cache PRA SEMPRE e
// persiste em disco: sem isso, cada restart custava uma chamada individual
// ao Nomus por produto distinto do período (dezenas), cada uma sujeita a 429
// com esperas de 30-50s — no pior caso, minutos só pra montar "Vendas por Produto".
const cacheProdutoPorId = carregarCacheProdutosDoDisco();
const cacheProdutoEmAndamento = new Map<number, Promise<Produto | null>>();

async function getProdutoPorId(id: number): Promise<Produto | null> {
  if (cacheProdutoPorId.has(id)) return cacheProdutoPorId.get(id) ?? null;

  const consultaExistente = cacheProdutoEmAndamento.get(id);
  if (consultaExistente) return consultaExistente;

  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) {
    throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  }

  const consulta = fetchComRetry(`${baseUrl}/produtos/${id}`, apiKey)
    .then((produto) => {
      cacheProdutoPorId.set(id, produto);
      persistirCacheProdutosNoDisco(cacheProdutoPorId);
      return produto as Produto;
    })
    .catch(() => {
      cacheProdutoPorId.set(id, null);
      return null;
    })
    .finally(() => cacheProdutoEmAndamento.delete(id));

  cacheProdutoEmAndamento.set(id, consulta);
  return consulta;
}

// Um mês específico ("mes:AAAA-MM") só é "fechado" quando já não é mais o mês
// corrente — nesse caso o dado não muda mais, então fica FIXO em cache pra
// sempre (nunca mais dispara nem atualização em segundo plano). O mês
// corrente (seja via periodo="mes" puro ou um "mes:" igual ao de hoje)
// continua com o TTL normal, porque pedidos novos ainda podem entrar nele.
function periodoEhFechado(chave: string): boolean {
  if (!chave.startsWith('mes:')) return false;
  const hoje = new Date();
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  return chave.slice(4) < mesAtual;
}

const PEDIDOS_EXCLUIDOS_DAS_VENDAS = new Set(['1737', '1738']);
const STATUS_ITEM_LIBERADO = 2;
const STATUS_ITEM_ATENDIDO_TOTALMENTE = 4;
const STATUS_ITENS_CONSIDERADOS_NAS_VENDAS = new Set([STATUS_ITEM_LIBERADO, STATUS_ITEM_ATENDIDO_TOTALMENTE]);

function filtrarPedidosConsideradosNasVendas(pedidos: Pedido[]): Pedido[] {
  const pedidosUnicos = new Map<string, Pedido>();

  for (const pedido of pedidos) {
    const codigo = chaveCodigoPedido(pedido.codigoPedido);
    if (codigo && PEDIDOS_EXCLUIDOS_DAS_VENDAS.has(codigo)) continue;

    // O cabeçalho não expõe status na API. Pra reproduzir "Liberado ou
    // Atendido Totalmente" sem aceitar pedidos mistos, o pedido precisa ter
    // ao menos um item e todos os itens devem estar no status 2 (Liberado)
    // ou 4 (Atendido Totalmente) — podendo misturar os dois entre si. Status
    // 1 (Aguardando Liberação), 3 (Atendido Parcialmente) e qualquer outro
    // ficam fora de todos os indicadores de vendas.
    const itens = pedido.itensPedido || [];
    const pedidoConsideradoNasVendas = itens.length > 0
      && itens.every((item) => item.status != null && STATUS_ITENS_CONSIDERADOS_NAS_VENDAS.has(item.status));
    if (!pedidoConsideradoNasVendas) continue;

    // Evita somar duas vezes o mesmo pedido se a API o repetir entre páginas.
    // Em uma eventual duplicidade de cadastro, preserva o registro de maior id.
    const chaveUnica = codigo || `id:${pedido.id}`;
    const existente = pedidosUnicos.get(chaveUnica);
    if (!existente || pedido.id > existente.id) pedidosUnicos.set(chaveUnica, pedido);
  }

  return [...pedidosUnicos.values()];
}

export interface FontePedidoGestao {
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
  observacoesNomus: string;
  produtos: string[];
  quantidadeItens: number;
}

// ---- Dashboard de Pedidos (pedidos em aberto + o que ainda há a receber) ----

export interface PedidoParaPainel {
  id: number;
  codigoPedido: string;
  idPessoaCliente?: number;
  idPessoaVendedor?: number;
  dataEmissao: string; // "dd/mm/aaaa" como vem do Nomus
  dataModificacao?: string;
  valorTotal: number;
  itens: Array<{ status?: number; dataEntrega?: string }>;
  /** Texto das observações do pedido, guardado só quando cita o Dirceu (pedidos liberados por ele: "Pedidos combinados"). */
  obsDirceu?: string;
  /** Alguma observação do pedido cita "contrato" (pedido de contrato: regra de prazo própria em "Pedidos Formato 2"). */
  contrato?: boolean;
}

/** Junta as observações do pedido (internas e gerais) sem acento e em minúsculas, para procurar palavras nelas. */
function textoDasObservacoes(pedido: Pedido): string {
  const partes = [pedido.observacoesInternas, pedido.observacoes].map((t) => String(t ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return [...new Set(partes)].join(' | ');
}
const semAcentoMinusculo = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** O texto das observações, se alguma citar "Dirceu" (sem diferenciar maiúscula nem acento). */
function observacaoQueCitaDirceu(pedido: Pedido): string | undefined {
  const texto = textoDasObservacoes(pedido);
  return /\bdirceu\b/.test(semAcentoMinusculo(texto)) ? texto.slice(0, 500) : undefined;
}

/** Alguma observação do pedido cita "contrato" (inclui "contratos", "contratado"...). */
const observacaoCitaContrato = (pedido: Pedido) => semAcentoMinusculo(textoDasObservacoes(pedido)).includes('contrato');

const paraPedidoDoPainel = (pedido: Pedido): PedidoParaPainel => ({
  id: pedido.id,
  codigoPedido: pedido.codigoPedido || String(pedido.id),
  idPessoaCliente: pedido.idPessoaCliente,
  idPessoaVendedor: pedido.idPessoaVendedor,
  dataEmissao: (pedido.dataEmissao || '').split(' ')[0],
  dataModificacao: pedido.dataModificacao,
  valorTotal: parseNum(pedido.valorTotal),
  itens: (pedido.itensPedido || []).map((item) => ({ status: item.status, dataEntrega: item.dataEntrega })),
  ...(observacaoQueCitaDirceu(pedido) ? { obsDirceu: observacaoQueCitaDirceu(pedido) } : {}),
  ...(observacaoCitaContrato(pedido) ? { contrato: true } : {}),
});

/**
 * Pedidos da GFERRO lidos do Nomus para o painel, no formato enxuto (sem observações nem produtos).
 * Com `modificadosDesde` lê só os que mudaram depois dessa data; com `emitidosApos`/`emitidosAntes` lê uma faixa
 * de datas de emissão (a varredura completa em etapas); sem nada lê tudo. Datas no formato AAAA-MM-DDTHH:mm:ss.
 */
export async function buscarPedidosParaPainel(
  filtro: { modificadosDesde?: string; emitidosApos?: string; emitidosAntes?: string } = {}
): Promise<PedidoParaPainel[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const query = filtro.modificadosDesde
    ? `dataModificacao>${filtro.modificadosDesde}`
    : `dataEmissao>${filtro.emitidosApos ?? '2019-12-31T23:59:59'};dataEmissao<${filtro.emitidosAntes ?? `${new Date().getFullYear() + 1}-01-01T00:00:00`}`;
  const pedidos = await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, comFiltroEmpresa(query));
  return pedidos.map(paraPedidoDoPainel);
}

/**
 * Os pedidos destes códigos ("PD 02158") como estão AGORA no Nomus, em lotes de 20 por consulta. A baixa (item atendido ou
 * cancelado) não muda a data de modificação do pedido, então quem precisa do status em dia tem de perguntar pelo código.
 */
export async function buscarPedidosPorCodigo(codigos: string[]): Promise<PedidoParaPainel[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const validos = [...new Set(codigos.filter((codigo) => /^[\w .\/-]+$/.test(codigo)))];
  const resultado: PedidoParaPainel[] = [];
  for (let i = 0; i < validos.length; i += 20) {
    // O filtro de empresa não entra na consulta (o "ou" entre os códigos misturaria com o "e"): a conferência é depois.
    const query = validos.slice(i, i + 20).map((codigo) => `codigoPedido=="${codigo}"`).join(',');
    for (const pedido of await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, query)) {
      if (pedido.idEmpresa !== undefined && pedido.idEmpresa !== ID_EMPRESA_GFERRO) continue; // instância compartilhada com a Constelha
      resultado.push(paraPedidoDoPainel(pedido));
    }
  }
  return resultado;
}

// ---- Pedidos cancelados (Dashboard > Financeiro > Cancelados) ----

const STATUS_ITEM_CANCELADOS = new Set([6, 8]); // Cancelado, Devolvido totalmente

export interface PedidoCanceladoNomus {
  numero: number;
  codigo: string;
  dataEmissao: string; // aaaa-mm-dd
  cliente?: string; // nome no cadastro do Nomus; vazio se não veio
  vendedor: string;
  valorTotal: number;
  valorRecebido: number;
  /** Quanto foi cadastrado nos recebíveis (soma do valor das parcelas, sem as anuladas). Ausente no retrato antigo. */
  valorCadastrado?: number;
  valorFrete: number;
}

/**
 * Os pedidos emitidos nos meses informados que estão cancelados: todos os itens cancelados/devolvidos no Nomus, ou o
 * número está em `numerosDoPcp` (a equipe marcou o pedido inteiro como cancelado no PCP).
 */
export async function lerPedidosCancelados(meses: string[], numerosDoPcp: number[] = []): Promise<PedidoCanceladoNomus[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const numeroDe = (p: Pedido) => Number(chaveCodigoPedido(p.codigoPedido) ?? 0);
  const emissaoIso = (p: Pedido) => dataBrParaIsoNomus(p.dataEmissao) ?? '';
  const achados = new Map<number, Pedido>();
  for (const status of STATUS_ITEM_CANCELADOS) {
    for (const p of await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, comFiltroEmpresa(`itensPedido.status==${status}`))) {
      const itens = p.itensPedido ?? [];
      if (itens.length && itens.every((i) => i.status != null && STATUS_ITEM_CANCELADOS.has(i.status))) achados.set(numeroDe(p), p);
    }
  }
  const soNoPcp = numerosDoPcp.filter((n) => !achados.has(n));
  for (let i = 0; i < soNoPcp.length; i += 20) {
    const query = soNoPcp.slice(i, i + 20).map((n) => `codigoPedido=="PD ${String(n).padStart(5, '0')}"`).join(',');
    for (const p of await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, query)) {
      if (p.idEmpresa === undefined || p.idEmpresa === ID_EMPRESA_GFERRO) achados.set(numeroDe(p), p);
    }
  }
  const doPeriodo = [...achados].filter(([numero, p]) => numero && meses.includes(emissaoIso(p).slice(0, 7)));
  if (!doPeriodo.length) return [];

  const idsClientes = [...new Set(doPeriodo.flatMap(([, p]) => (p.idPessoaCliente != null ? [p.idPessoaCliente] : [])))];
  const [vendedores, contas, clientes] = await Promise.all([
    getVendedores(),
    buscarContasDosPedidos(doPeriodo.map(([numero]) => numero)),
    // Sem o nome do cliente a tela ainda funciona (mostra só o vendedor).
    buscarLocalDasPessoas(idsClientes).catch((erro) => { console.error('[cancelados] nomes dos clientes:', erro?.message ?? erro); return []; }),
  ]);
  const nomes = new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));
  const nomesClientes = new Map<number, string>(clientes.map((c): [number, string] => [c.id, c.nome]));
  const recebido = new Map<number, number>();
  const cadastrado = new Map<number, number>();
  for (const c of contas) {
    const numero = Number(chaveCodigoPedido(c.descricaoLancamento) ?? 0);
    recebido.set(numero, (recebido.get(numero) ?? 0) + c.recebido);
    // Parcela baixada sem entrar dinheiro nenhum foi anulada: não entra no que foi cadastrado.
    const anulada = c.quitada && c.recebido === 0;
    cadastrado.set(numero, (cadastrado.get(numero) ?? 0) + (anulada ? 0 : c.valor));
  }
  return doPeriodo.map(([numero, p]) => ({
    numero,
    codigo: p.codigoPedido || `PD ${String(numero).padStart(5, '0')}`,
    dataEmissao: emissaoIso(p),
    cliente: (p.idPessoaCliente != null && nomesClientes.get(p.idPessoaCliente)) || '',
    vendedor: (p.idPessoaVendedor != null && nomes.get(p.idPessoaVendedor)) || 'Sem vendedor',
    valorTotal: parseNum(p.valorTotal),
    valorRecebido: Math.round((recebido.get(numero) ?? 0) * 100) / 100,
    valorCadastrado: Math.round((cadastrado.get(numero) ?? 0) * 100) / 100,
    valorFrete: valorFretesEOutrosPedido(p),
  }));
}

export interface ContaDoPedidoNomus {
  descricaoLancamento: string;
  saldo: number; // o que falta nesta parcela
  valor: number;
  recebido: number; // o que já entrou nesta parcela
  dataVencimento: string; // "dd/mm/aaaa"
  dataBaixa: string; // "dd/mm/aaaa" (vazio se ainda não baixada)
  forma: string; // forma de pagamento da baixa ("Pix", "Dinheiro"...), vazio se não vier
  quitada: boolean;
}

/**
 * Todas as parcelas a receber (abertas e quitadas) dos pedidos informados, ligadas pela descrição
 * "Pedido PD nnnnn - Parcela x de y". Consulta em lotes de 20 pedidos (curinga no final da descrição).
 */
export async function buscarContasDosPedidos(numeros: number[]): Promise<ContaDoPedidoNomus[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const resultado: ContaDoPedidoNomus[] = [];
  for (let i = 0; i < numeros.length; i += 20) {
    // O filtro de empresa não entra na consulta (o "ou" entre os pedidos misturaria com o "e"): a conferência é depois.
    const query = numeros.slice(i, i + 20).map((n) => `descricaoLancamento=="Pedido PD ${String(n).padStart(5, '0')}*"`).join(',');
    const contas = await coletarTudo<ContaFinanceiraRaw & { descricaoLancamento?: string; valorRecebido?: string | number; idEmpresa?: number; nomeFormaPagamento?: string }>('contasReceber', baseUrl, apiKey, query);
    for (const conta of contas) {
      if (conta.idEmpresa !== undefined && conta.idEmpresa !== ID_EMPRESA_GFERRO) continue; // instância compartilhada com a Constelha
      resultado.push({
        descricaoLancamento: conta.descricaoLancamento || '',
        saldo: Math.abs(parseNum(conta.saldoReceber)),
        valor: Math.abs(parseNum(conta.valorReceber)),
        recebido: Math.abs(parseNum(conta.valorRecebido)),
        dataVencimento: (conta.dataVencimento || '').split(' ')[0],
        dataBaixa: (conta.dataBaixa || '').split(' ')[0],
        forma: conta.nomeFormaPagamento || '',
        quitada: conta.status === true,
      });
    }
  }
  return resultado;
}

export interface PedidoDaEntregaNomus {
  numero: number;
  valorTotal: number;
  idPessoaVendedor?: number;
  parcelas: Array<{ observacao: string; valor: number; idFormaPagamento: number | null }>;
  prazoIso: string | null; // data prometida: a mais tardia entre os itens, ou a data padrão do pedido
  prazoOrigem: 'itens' | 'padrao' | null;
}

const dataBrParaIsoNomus = (texto?: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(texto ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/**
 * Pedidos (valor, vendedor, parcelas e data prometida) dos números informados, em lotes de 20 por consulta.
 * Pedido que o Nomus não devolve simplesmente não aparece no resultado.
 */
export async function buscarPedidosDasEntregas(numeros: number[]): Promise<PedidoDaEntregaNomus[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const porNumero = new Map<number, Pedido>();
  for (let i = 0; i < numeros.length; i += 20) {
    const query = numeros.slice(i, i + 20).map((n) => `codigoPedido=="PD ${String(n).padStart(5, '0')}"`).join(',');
    for (const pedido of await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, query)) {
      if (pedido.idEmpresa !== undefined && pedido.idEmpresa !== ID_EMPRESA_GFERRO) continue; // instância compartilhada com a Constelha
      const numero = numeroDoCodigoPedido(pedido.codigoPedido);
      if (numero === null) continue;
      const existente = porNumero.get(numero);
      if (!existente || pedido.id > existente.id) porNumero.set(numero, pedido);
    }
  }
  return [...porNumero].map(([numero, pedido]) => paraPedidoDaEntrega(numero, pedido));
}

// Itens dos pedidos (produto, quantidade e unidade) de uma lista de pedidos, para a metragem de telha de "Pedidos Formato 2".
// O estado guardado do painel de pedidos só traz o status dos itens, então estes são lidos à parte: poucos pedidos, em lotes de
// 20 por consulta, guardados em memória e em data/pedidos-itens.json (renovados a cada 30 minutos). Quem pede nunca espera.
export interface ItemDoPedido { idProduto: number; quantidade: number; idUnidadeMedida: number | null }
interface ItensGuardados { atualizadoEm: number; itens: ItemDoPedido[] }
const ARQUIVO_ITENS_DOS_PEDIDOS = path.join(PASTA_CACHE_DISCO, 'pedidos-itens.json');
const ITENS_VALIDOS_POR_MS = 30 * 60_000;

function carregarItensDosPedidosDoDisco(): Map<number, ItensGuardados> {
  try {
    const lido = JSON.parse(readFileSync(ARQUIVO_ITENS_DOS_PEDIDOS, 'utf-8')) as Record<string, ItensGuardados>;
    return new Map(Object.entries(lido).map(([numero, guardado]) => [Number(numero), guardado]));
  } catch {
    return new Map();
  }
}
const itensPorNumeroDoPedido = carregarItensDosPedidosDoDisco();
let leituraDeItensEmAndamento: Promise<void> | null = null;

/** Itens já lidos de cada pedido (por número). Pedido que ainda não foi lido não aparece. */
export function itensDosPedidosGuardados(): ReadonlyMap<number, ItemDoPedido[]> {
  return new Map([...itensPorNumeroDoPedido].map(([numero, guardado]) => [numero, guardado.itens]));
}

/** Descrição do produto se já está guardada; undefined enquanto não (e dispara a leitura em segundo plano); null se o Nomus não a tem. */
export function descricaoDoProdutoGuardada(id: number): string | null | undefined {
  if (cacheProdutoPorId.has(id)) return cacheProdutoPorId.get(id)?.descricao ?? null;
  void getProdutoPorId(id).catch(() => undefined);
  return undefined;
}

/** Lê no Nomus os itens dos pedidos que faltam ou estão vencidos (uma leitura por vez) e as descrições dos produtos deles. */
export function atualizarItensDosPedidos(numeros: number[]): Promise<void> {
  if (leituraDeItensEmAndamento) return leituraDeItensEmAndamento;
  const agora = Date.now();
  const precisam = numeros.filter((n) => { const g = itensPorNumeroDoPedido.get(n); return !g || agora - g.atualizadoEm > ITENS_VALIDOS_POR_MS; });
  if (precisam.length === 0) return Promise.resolve();
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) return Promise.reject(new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env'));
  leituraDeItensEmAndamento = (async () => {
    for (let i = 0; i < precisam.length; i += 20) {
      const lote = precisam.slice(i, i + 20);
      const query = lote.map((n) => `codigoPedido=="PD ${String(n).padStart(5, '0')}"`).join(',');
      const achados = new Map<number, Pedido>();
      for (const pedido of await coletarTudo<Pedido>('pedidos', baseUrl, apiKey, query)) {
        if (pedido.idEmpresa !== undefined && pedido.idEmpresa !== ID_EMPRESA_GFERRO) continue; // instância compartilhada com a Constelha
        const numero = numeroDoCodigoPedido(pedido.codigoPedido);
        if (numero === null) continue;
        const existente = achados.get(numero);
        if (!existente || pedido.id > existente.id) achados.set(numero, pedido);
      }
      for (const numero of lote) {
        const pedido = achados.get(numero);
        if (!pedido && itensPorNumeroDoPedido.has(numero)) continue; // o Nomus não devolveu agora: vale o que já se tinha
        const itens = (pedido?.itensPedido ?? []).flatMap((item): ItemDoPedido[] => (item.idProduto == null ? [] : [{ idProduto: item.idProduto, quantidade: parseNum(item.quantidade), idUnidadeMedida: item.idUnidadeMedida ?? null }]));
        itensPorNumeroDoPedido.set(numero, { atualizadoEm: Date.now(), itens });
      }
    }
    try {
      mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
      writeFileSync(ARQUIVO_ITENS_DOS_PEDIDOS, JSON.stringify(Object.fromEntries(itensPorNumeroDoPedido)), 'utf-8');
    } catch (err) {
      console.error('[nomus] falha ao persistir os itens dos pedidos:', err);
    }
    const idsDosProdutos = new Set(numeros.flatMap((n) => (itensPorNumeroDoPedido.get(n)?.itens ?? []).map((item) => item.idProduto)));
    for (const id of idsDosProdutos) await getProdutoPorId(id).catch(() => null); // aquece as descrições (uma de cada vez, na fila do Nomus)
  })().finally(() => { leituraDeItensEmAndamento = null; });
  return leituraDeItensEmAndamento;
}

// O Nomus escreve o valor da parcela sem decimais quando ele é inteiro, mas já com o ponto de milhar: "4.575" é 4575 (e não
// 4,575). Com vírgula ("4.575,50") vale a leitura normal.
function parseValorDeParcela(valor: unknown): number {
  const texto = String(valor ?? '').trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(texto)) return Number(texto.replace(/\./g, ''));
  return parseNum(valor);
}

function paraPedidoDaEntrega(numero: number, pedido: Pedido): PedidoDaEntregaNomus {
  const dosItens = (pedido.itensPedido ?? []).map((item) => dataBrParaIsoNomus(item.dataEntrega)).filter((d): d is string => !!d).sort();
  const padrao = dataBrParaIsoNomus(pedido.dataEntregaPadrao);
  return {
    numero,
    valorTotal: parseNum(pedido.valorTotal),
    idPessoaVendedor: pedido.idPessoaVendedor,
    parcelas: (pedido.parcelas ?? []).map((parcela) => ({ observacao: parcela.observacao ?? '', valor: parseValorDeParcela(parcela.valorParcela), idFormaPagamento: parcela.idFormaPagamento ?? null })),
    prazoIso: dosItens.length > 0 ? dosItens[dosItens.length - 1] : padrao,
    prazoOrigem: dosItens.length > 0 ? 'itens' : padrao ? 'padrao' : null,
  };
}

/**
 * Pedidos dos números informados que a intranet JÁ tem guardados (cache mensal dos pedidos do painel de vendas, completo:
 * com parcelas, itens e vendedor). Evita consultar o Nomus de novo; o que não estiver nos meses guardados fica de fora.
 */
export function pedidosDoCacheDoPainel(numeros: number[]): PedidoDaEntregaNomus[] {
  const procurados = new Set(numeros);
  const porNumero = new Map<number, Pedido>();
  for (const { pedidos } of cachePedidosPorPeriodo.values()) {
    for (const pedido of pedidos) {
      if (pedido.idEmpresa !== undefined && pedido.idEmpresa !== ID_EMPRESA_GFERRO) continue;
      const numero = numeroDoCodigoPedido(pedido.codigoPedido);
      if (numero === null || !procurados.has(numero)) continue;
      const existente = porNumero.get(numero);
      if (!existente || pedido.id > existente.id) porNumero.set(numero, pedido);
    }
  }
  return [...porNumero].map(([numero, pedido]) => paraPedidoDaEntrega(numero, pedido));
}

/** id -> nome das formas de pagamento do Nomus ("Pix", "Dinheiro"...). */
export async function buscarFormasPagamento(): Promise<Map<number, string>> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const formas = await coletarTudo<{ id: number; nome?: string }>('formasPagamento', baseUrl, apiKey);
  return new Map(formas.filter((f) => f.nome).map((f) => [f.id, f.nome as string]));
}

// ---- Mapa de pedidos (pedidos por cidade e estado) ----

export interface PedidoParaMapa {
  id: number;
  codigoPedido: string;
  idPessoaCliente?: number;
  idPessoaVendedor?: number;
  dataEmissao: string; // aaaa-mm-dd
  valorTotal: number;
}

/**
 * Pedidos emitidos no mês ("AAAA-MM"), de qualquer status (menos os cancelados por completo), a partir do cache mensal
 * dos pedidos. Devolve null — e dispara a leitura do mês no Nomus em segundo plano — quando o mês ainda não foi lido.
 */
export async function pedidosDoMesParaMapa(mes: string): Promise<{ pedidos: PedidoParaMapa[]; atualizadoEm: number } | null> {
  const chave = chavePedidos('mes', mes);
  if (!cachePedidosPorPeriodo.has(chave)) {
    getPedidosBrutosDoPeriodo('mes', mes, undefined, TTL_PEDIDOS_DA_LOJA_MS).catch((erro) =>
      console.error('[nomus] falha ao ler os pedidos do mês para o mapa:', erro?.message ?? erro)
    );
    return null;
  }
  const brutos = await getPedidosBrutosDoPeriodo('mes', mes, undefined, TTL_PEDIDOS_DA_LOJA_MS); // stale-while-revalidate: volta na hora
  const unicos = new Map<string, Pedido>();
  for (const pedido of brutos) {
    const codigo = chaveCodigoPedido(pedido.codigoPedido);
    if (codigo && PEDIDOS_EXCLUIDOS_DAS_VENDAS.has(codigo)) continue;
    const itens = pedido.itensPedido ?? [];
    if (itens.length > 0 && itens.every((item) => item.status === 6 || item.status === 8)) continue; // cancelado/devolvido por completo
    const chaveUnica = codigo || `id:${pedido.id}`;
    const existente = unicos.get(chaveUnica);
    if (!existente || pedido.id > existente.id) unicos.set(chaveUnica, pedido);
  }
  return {
    atualizadoEm: cachePedidosPorPeriodo.get(chave)?.atualizadoEm ?? Date.now(),
    pedidos: [...unicos.values()].map((pedido) => ({
      id: pedido.id,
      codigoPedido: pedido.codigoPedido || String(pedido.id),
      idPessoaCliente: pedido.idPessoaCliente,
      idPessoaVendedor: pedido.idPessoaVendedor,
      dataEmissao: dataBrParaIsoNomus(pedido.dataEmissao) ?? '',
      valorTotal: parseNum(pedido.valorTotal),
    })),
  };
}

interface EnderecoNomus {
  ativo?: boolean;
  tipoEndereco?: string;
  tipoLogradouro?: string;
  endereco?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  bairroDistrito?: string;
  cep?: string;
  municipio?: string;
  uf?: string;
}

/** "RUA DAS FLORES, 120 - Centro - Sorocaba/SP - CEP 18000-000" a partir dos campos de endereço do Nomus. */
function formatarEnderecoNomus(e: EnderecoNomus): string {
  const texto = (valor?: string) => String(valor ?? '').trim();
  const logradouro = texto(e.endereco);
  const tipo = texto(e.tipoLogradouro);
  const rua = logradouro && tipo && !logradouro.toUpperCase().startsWith(tipo.toUpperCase()) ? `${tipo} ${logradouro}` : logradouro;
  const ruaNumero = [rua, texto(e.numero)].filter(Boolean).join(', ');
  const cidade = [texto(e.municipio), texto(e.uf)].filter(Boolean).join('/');
  return [ruaNumero, texto(e.complemento), texto(e.bairro) || texto(e.bairroDistrito), cidade, texto(e.cep) ? `CEP ${texto(e.cep)}` : ''].filter(Boolean).join(' - ');
}

/**
 * Nome, cidade, estado e endereço (cadastro do Nomus) das pessoas informadas, em lotes de 20 por consulta. O endereço é o
 * de entrega cadastrado (tipo "Entrega"); sem ele, o endereço principal. O pedido em si não guarda endereço.
 */
export async function buscarLocalDasPessoas(ids: number[]): Promise<Array<{ id: number; nome: string; municipio: string; uf: string; endereco: string; enderecoEntrega: boolean }>> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const resultado: Array<{ id: number; nome: string; municipio: string; uf: string; endereco: string; enderecoEntrega: boolean }> = [];
  for (let i = 0; i < ids.length; i += 20) {
    const query = ids.slice(i, i + 20).map((id) => `id==${id}`).join(',');
    for (const pessoa of await coletarTudo<EnderecoNomus & { id: number; nome?: string; enderecos?: EnderecoNomus[] }>('pessoas', baseUrl, apiKey, query)) {
      const entrega = (pessoa.enderecos ?? []).find((e) => e.ativo !== false && /entrega/i.test(String(e.tipoEndereco ?? '')) && formatarEnderecoNomus(e));
      // A cidade do mapa é a do endereço de entrega (quando ele tem município e UF); senão, a do endereço principal.
      const cidadeDaEntrega = entrega && String(entrega.municipio ?? '').trim() && String(entrega.uf ?? '').trim() ? entrega : null;
      resultado.push({
        id: pessoa.id,
        nome: String(pessoa.nome ?? '').trim(),
        municipio: String((cidadeDaEntrega ?? pessoa).municipio ?? '').trim(),
        uf: String((cidadeDaEntrega ?? pessoa).uf ?? '').trim().toUpperCase(),
        endereco: entrega ? formatarEnderecoNomus(entrega) : formatarEnderecoNomus(pessoa),
        enderecoEntrega: !!entrega,
      });
    }
  }
  return resultado;
}

/** Nome de cada vendedor por id (do cache de vendedores). */
export async function nomesDosVendedores(): Promise<Map<number, string>> {
  const vendedores = await getVendedores();
  return new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));
}

/** Código do pedido ("PD 02208", "Pedido PD 02208 - parcela 1") -> número sem zeros à esquerda, ou null. */
export function numeroDoCodigoPedido(texto?: string): number | null {
  const numero = chaveCodigoPedido(texto);
  return numero ? Number(numero) : null;
}

/**
 * Dinheiro que entrou dos pedidos de venda entre as duas datas (AAAA-MM-DD, inclusive): um item por recebimento lançado no
 * Nomus ("Pedido PD 02529 - Parcela 1 de 2"), no dia em que entrou. Recebimento sem número de pedido fica de fora.
 */
export async function lerEntradasDePedidos(inicio: string, fim: string): Promise<Array<{ dia: string; numero: number; valor: number }>> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const periodo = intervaloQuery('dataRecebimento', new Date(`${inicio}T12:00:00`), new Date(`${fim}T12:00:00`));
  const lidos = await coletarTudo<RecebimentoRaw & { descricaoLancamento?: string; idEmpresa?: number }>('recebimentos', baseUrl, apiKey, comFiltroEmpresa(periodo));
  const unicos = new Map(lidos.map((r) => [r.id, r]));
  return [...unicos.values()].flatMap((r) => {
    if (r.idEmpresa !== undefined && r.idEmpresa !== ID_EMPRESA_GFERRO) return []; // instância compartilhada com a Constelha
    const numero = numeroDoCodigoPedido(r.descricaoLancamento);
    const valor = parseNum(r.valorRecebido);
    const dia = (r.dataRecebimento ?? '').split(' ')[0].split('/').reverse().join('-');
    return numero && valor > 0 && dia ? [{ dia, numero, valor }] : [];
  });
}

// Matéria prima do Fluxo de Caixa = o grupo do CMV nas classificações financeiras.
const GRUPO_DO_CMV = GRUPOS_CLASSIFICACAO_FINANCEIRA['4'];
const isoDeBr = (data?: string) => (data ?? '').split(' ')[0].split('/').reverse().join('-');

/** O que foi pago de matéria prima (CMV) entre `inicio` e `fim`, no dia do pagamento. */
export async function lerPagamentosDeMateriaPrima(inicio: string, fim: string): Promise<Array<{ dia: string; valor: number; conta?: string }>> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const periodo = intervaloQuery('dataPagamento', new Date(`${inicio}T12:00:00`), new Date(`${fim}T12:00:00`));
  const lidos = await coletarTudo<PagamentoRaw & { idEmpresa?: number }>('pagamentos', baseUrl, apiKey, comFiltroEmpresa(periodo));
  return [...new Map(lidos.map((p) => [p.id, p])).values()].flatMap((p) => {
    if (p.idEmpresa !== undefined && p.idEmpresa !== ID_EMPRESA_GFERRO) return []; // instância compartilhada com a Constelha
    if (!p.nomeClassificacaoFinanceira || grupoDaClassificacaoPorNome(p.nomeClassificacaoFinanceira) !== GRUPO_DO_CMV) return [];
    const valor = Math.abs(parseNum(p.valorPago));
    const dia = isoDeBr(p.dataPagamento);
    return valor > 0 && dia ? [{ dia, valor, ...(p.idContaPagar != null ? { conta: String(p.idContaPagar) } : {}) }] : [];
  });
}

/**
 * Matéria prima (CMV) ainda a pagar, na data programada (agendamento; sem ele, vencimento), como no Planejamento
 * Financeiro. A busca é pelo vencimento, desde 90 dias atrás para pegar o que foi reagendado: a consulta `status=false`
 * devolve só uma parte das contas em aberto. A classificação "4.*" (CMV) vai na consulta, senão a leitura leva minutos.
 */
export async function lerMateriaPrimaAPagar(hoje: string): Promise<Array<{ id: string; fornecedor: string; vencimento: string; valor: number }>> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  const base = new Date(`${hoje}T12:00:00`);
  const desde = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 90);
  const ate = new Date(base.getFullYear() + 2, base.getMonth(), base.getDate());
  const lidas = await coletarTudo<ContaFinanceiraRaw & { idEmpresa?: number }>('contasPagar', baseUrl, apiKey, comFiltroEmpresa(`classificacao=="4.*";${intervaloQuery('dataVencimento', desde, ate)}`));
  return [...new Map(lidas.map((c) => [c.id, c])).values()].flatMap((c) => {
    if (c.idEmpresa !== undefined && c.idEmpresa !== ID_EMPRESA_GFERRO) return [];
    if (!c.classificacao || grupoDaClassificacao(c.classificacao) !== GRUPO_DO_CMV) return [];
    const valor = Math.abs(parseNum(c.saldoReceber));
    const vencimento = (c.dataAgendamento || c.dataVencimento || '').split(' ')[0];
    return valor > 0 && vencimento ? [{ id: String(c.id), fornecedor: c.nomePessoa || 'Fornecedor', vencimento, valor }] : [];
  });
}

/** Fonte do painel operacional: somente pedidos cujos itens continuam liberados. */
export async function buscarPedidosLiberadosParaGestao(dataInicio = '2019-12-31T23:59:59'): Promise<FontePedidoGestao[]> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');

  const fim = `${new Date().getFullYear() + 1}-01-01T00:00:00`;
  const pedidosBrutos = await coletarTudo<Pedido>(
    'pedidos',
    baseUrl,
    apiKey,
    comFiltroEmpresa(`dataEmissao>${dataInicio};dataEmissao<${fim}`)
  );
  const pedidos = pedidosBrutos.filter((pedido) => {
    const itens = pedido.itensPedido || [];
    return itens.length > 0 && itens.every((item) => item.status === STATUS_ITEM_LIBERADO);
  });

  const vendedores = cacheVendedores?.vendedores ?? await getVendedores();
  const vendedoresPorId = new Map(vendedores.map((vendedor) => [vendedor.id, vendedor.nome || `Vendedor #${vendedor.id}`]));

  const idsProdutos = new Set(pedidos.flatMap((pedido) => (pedido.itensPedido || []).map((item) => item.idProduto).filter((id): id is number => id != null)));
  await Promise.all([...idsProdutos].map((id) => getProdutoPorId(id)));

  return pedidos.map((pedido) => {
    const prazos = (pedido.itensPedido || []).map((item) => item.dataEntrega || '').filter(Boolean).sort();
    const produtos = (pedido.itensPedido || []).map((item) => {
      const produto = item.idProduto ? cacheProdutoPorId.get(item.idProduto) : null;
      const descricao = produto?.descricao || (item.idProduto ? `Produto #${item.idProduto}` : 'Produto');
      const complemento = item.informacoesAdicionaisProduto?.trim();
      return complemento ? `${descricao} - ${complemento}` : descricao;
    });
    return {
      id: pedido.id,
      codigoPedido: pedido.codigoPedido || String(pedido.id),
      dataEmissao: pedido.dataEmissao || '',
      dataModificacao: pedido.dataModificacao,
      idPessoaCliente: pedido.idPessoaCliente,
      cliente: pedido.idPessoaCliente ? `Cliente #${pedido.idPessoaCliente}` : 'Cliente não informado',
      telefone: '',
      cidade: '',
      idPessoaVendedor: pedido.idPessoaVendedor,
      vendedor: pedido.idPessoaVendedor ? vendedoresPorId.get(pedido.idPessoaVendedor) || `Vendedor #${pedido.idPessoaVendedor}` : 'Não informado',
      valorTotal: parseNum(pedido.valorTotal),
      prazoNomus: prazos.at(-1),
      observacoesNomus: [pedido.observacoes, pedido.observacoesInternas].filter(Boolean).join('\n'),
      produtos,
      quantidadeItens: pedido.itensPedido?.length || 0,
    };
  });
}

async function getPedidosDoPeriodo(periodo: Periodo, mes?: string, intervalo?: IntervaloVendas): Promise<Pedido[]> {
  return filtrarPedidosConsideradosNasVendas(await getPedidosBrutosDoPeriodo(periodo, mes, intervalo));
}

// Todos os pedidos emitidos no período, de qualquer status (cache em memória/disco).
async function getPedidosBrutosDoPeriodo(periodo: Periodo, mes?: string, intervalo?: IntervaloVendas, ttlMs: number = CACHE_TTL_MS): Promise<Pedido[]> {
  const chave = chavePedidos(periodo, mes, intervalo);
  const agora = Date.now();
  const cacheado = cachePedidosPorPeriodo.get(chave);
  if (cacheado && (periodoEhFechado(chave) || agora - cacheado.atualizadoEm < ttlMs)) {
    return cacheado.pedidos;
  }

  let emAndamento = cachePedidosEmAndamento.get(chave);
  if (!emAndamento) {
    const { baseUrl, apiKey } = getConfig();
    if (!baseUrl || !apiKey) {
      throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
    }
    const mesReferencia = periodo === 'mes' && mes ? parseMesReferencia(mes) : undefined;
    const query = periodoParaQuery(periodo, mesReferencia, intervalo);
    emAndamento = coletarTudo<Pedido>('pedidos', baseUrl, apiKey, query)
      .then((pedidos) => {
        const novo = { atualizadoEm: Date.now(), pedidos };
        cachePedidosPorPeriodo.set(chave, novo);
        persistirCachePedidosNoDisco(cachePedidosPorPeriodo);
        return novo;
      })
      .finally(() => {
        cachePedidosEmAndamento.delete(chave);
      });
    cachePedidosEmAndamento.set(chave, emAndamento);
  }

  const resultado = cacheado ?? (await emAndamento);
  return resultado.pedidos;
}

// A relação de pedidos da loja reaproveita o que já está guardado por mais tempo que
// o painel: cada releitura de um período é uma varredura lenta no Nomus, e a tela
// consulta o servidor a cada minuto. O mês corrente continua fresco pelo job de
// atualização; meses fechados nunca expiram (ver periodoEhFechado).
const TTL_PEDIDOS_DA_LOJA_MS = 15 * 60 * 1000;

// Deixa lidos os últimos meses fechados (e a lista de vendedores) para a relação de pedidos abrir na hora:
// sem isso, o primeiro acesso a cada mês levava minutos de varredura no Nomus. Um mês de cada vez, só o que
// ainda não está guardado; meses fechados nunca expiram, então isso só trabalha na primeira vez.
export async function aquecerRelacaoDePedidos(quantidadeDeMeses: number): Promise<void> {
  try {
    await getVendedores();
    const hoje = new Date();
    for (let i = 1; i <= quantidadeDeMeses; i++) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (cachePedidosPorPeriodo.has(chavePedidos('mes', mes))) continue;
      await getPedidosBrutosDoPeriodo('mes', mes, undefined, TTL_PEDIDOS_DA_LOJA_MS);
      console.log(`[nomus] pedidos de ${mes} guardados para a relação de pedidos`);
    }
  } catch (erro: any) {
    console.error('[nomus] não foi possível pré-carregar os meses da relação de pedidos:', erro?.message ?? erro);
  }
}

// Pedidos de uma loja (de qualquer status) emitidos no período, pra relação de
// prazos. Mesma regra de loja do resumo (vendedor -> loja), mesma exclusão de
// pedidos inválidos e de duplicados — só não filtra por status. Com lojaId null
// traz os pedidos de todas as lojas (e os de vendedor sem loja), cada um com o id
// da sua loja em `loja`.
export async function getPedidosBrutosDaLoja(
  periodo: Periodo,
  lojaId: string | null,
  mes?: string,
  intervalo?: IntervaloVendas
): Promise<{ pedidos: Array<{ pedido: Pedido; vendedor: string; loja?: string }>; atualizadoEm: string; fechamentoOficial?: boolean; carregando?: boolean }> {
  // Agosto/2026 tem totais de vendas lançados à mão, mas os pedidos continuam no Nomus: a relação de prazos
  // lista todos eles como nos demais meses (só os totais do painel seguem o fechamento oficial).

  // Período (ou lista de vendedores) que ainda não foi lido: a varredura no Nomus leva minutos, mais do que um
  // pedido HTTP aguenta (o proxy derruba). Dispara a leitura em segundo plano e responde "carregando"; a tela
  // pergunta de novo.
  if (!cachePedidosPorPeriodo.has(chavePedidos(periodo, mes, intervalo)) || !cacheVendedores) {
    const falhou = (erro: any) => console.error('[nomus] falha ao ler os dados da relação de pedidos:', erro?.message ?? erro);
    getPedidosBrutosDoPeriodo(periodo, mes, intervalo, TTL_PEDIDOS_DA_LOJA_MS).catch(falhou);
    getVendedores().catch(falhou);
    return { pedidos: [], atualizadoEm: new Date().toISOString(), carregando: true };
  }

  const [brutos, vendedores] = await Promise.all([getPedidosBrutosDoPeriodo(periodo, mes, intervalo, TTL_PEDIDOS_DA_LOJA_MS), getVendedores()]);
  const nomes = new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));

  const unicos = new Map<string, Pedido>();
  for (const pedido of brutos) {
    const codigo = chaveCodigoPedido(pedido.codigoPedido);
    if (codigo && PEDIDOS_EXCLUIDOS_DAS_VENDAS.has(codigo)) continue;
    const chaveUnica = codigo || `id:${pedido.id}`;
    const existente = unicos.get(chaveUnica);
    if (!existente || pedido.id > existente.id) unicos.set(chaveUnica, pedido);
  }

  const pedidos = [...unicos.values()].flatMap((pedido) => {
    const nome = pedido.idPessoaVendedor != null ? nomes.get(pedido.idPessoaVendedor) : undefined;
    const lojaDoPedido = nome != null ? lojaDoVendedor(nome) : undefined;
    if (lojaId === null) return [{ pedido, vendedor: nome ?? 'Sem vendedor', loja: lojaDoPedido }];
    return nome != null && lojaDoPedido === lojaId ? [{ pedido, vendedor: nome }] : [];
  });
  const atualizadoEm = cachePedidosPorPeriodo.get(chavePedidos(periodo, mes, intervalo))?.atualizadoEm ?? Date.now();
  return { pedidos, atualizadoEm: new Date(atualizadoEm).toISOString() };
}

function parseDataPedido(data?: string): Date | null {
  if (!data) return null;
  const [parteData] = data.split(' ');
  const [dia, mes, ano] = parteData.split('/').map(Number);
  return dia && mes && ano ? new Date(ano, mes - 1, dia) : null;
}

function dataEmissaoPedido(data?: string): Date | null {
  return parseDataPedido(data);
}

function dataReferenciaPedido(pedido: Pedido): Date | null {
  return parseDataPedido(pedido.dataEmissao);
}

export interface GestaoMetaLojaMensal {
  id: string;
  nome: string;
  meta: number;
  totalRealizado: number;
  realizadoPorDia: Record<string, number>;
}

export async function getGestaoMetasMensais(mes: string): Promise<{
  mes: string;
  lojas: GestaoMetaLojaMensal[];
  atualizadoEm: string;
}> {
  const referencia = parseMesReferencia(mes);
  if (!referencia) throw Object.assign(new Error('Mês inválido. Use AAAA-MM.'), { status: 400 });

  const [pedidos, vendedores] = await Promise.all([
    getPedidosDoPeriodo('mes', mes),
    getVendedores(),
  ]);
  const nomeVendedorPorId = new Map(vendedores.map((vendedor) => [
    vendedor.id,
    vendedor.nome || `Vendedor #${vendedor.id}`,
  ]));
  const metasConfiguradas = obterMetasMensais(mes);
  const lojas = new Map<string, GestaoMetaLojaMensal>(LOJAS.map((loja) => [loja.id, {
    id: loja.id,
    nome: loja.nome,
    meta: metasConfiguradas[loja.id] ?? loja.metaVendas ?? 0,
    totalRealizado: 0,
    realizadoPorDia: {} as Record<string, number>,
  }]));

  for (const pedido of pedidos) {
    if (pedido.idPessoaVendedor == null) continue;
    const nomeVendedor = nomeVendedorPorId.get(pedido.idPessoaVendedor);
    const lojaId = nomeVendedor ? lojaDoVendedor(nomeVendedor) : undefined;
    const loja = lojaId ? lojas.get(lojaId) : undefined;
    const data = dataReferenciaPedido(pedido);
    if (!loja || !data) continue;
    const chaveDia = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
    const valor = parseNum(pedido.valorTotal);
    loja.totalRealizado += valor;
    loja.realizadoPorDia[chaveDia] = (loja.realizadoPorDia[chaveDia] ?? 0) + valor;
  }

  const atualizadoEm = Math.max(
    cachePedidosPorPeriodo.get(chavePedidos('mes', mes))?.atualizadoEm ?? 0,
    cacheVendedores?.atualizadoEm ?? 0
  );
  return {
    mes,
    lojas: Array.from(lojas.values()),
    atualizadoEm: new Date(atualizadoEm || Date.now()).toISOString(),
  };
}

async function getFinanceiroDosPedidos(
  periodo: Periodo,
  mes: string | undefined,
  pedidos: Pedido[],
  aguardarPrimeiraConsulta = false,
  intervalo?: IntervaloVendas
): Promise<{ contas: FinanceiroPedidoRaw[]; carregando: boolean }> {
  if (pedidos.length === 0) return { contas: [], carregando: false };
  const chave = chavePedidos(periodo, mes, intervalo);
  const agora = Date.now();
  const cacheado = cacheFinanceiroPedidosPorPeriodo.get(chave);
  if (cacheado && agora - cacheado.atualizadoEm < CACHE_TTL_MS) {
    return { contas: cacheado.contas, carregando: false };
  }

  let emAndamento = cacheFinanceiroPedidosEmAndamento.get(chave);
  if (!emAndamento) {
    const { baseUrl, apiKey } = getConfig();
    if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');

    // As contas a receber mantêm a competência original da emissão; usamos
    // as datas extremas dos pedidos para localizar somente suas parcelas.
    const datas = pedidos
      .map((pedido) => dataEmissaoPedido(pedido.dataEmissao))
      .filter((data): data is Date => data != null);
    if (datas.length === 0) return { contas: [], carregando: false };
    const inicio = new Date(Math.min(...datas.map((data) => data.getTime())));
    const fim = new Date(Math.max(...datas.map((data) => data.getTime())));
    const query = comFiltroEmpresa(intervaloQuery('dataCompetencia', inicio, fim));

    emAndamento = coletarTudo<FinanceiroPedidoRaw>('contasReceber', baseUrl, apiKey, query)
      .then((contas) => {
        const novo = { atualizadoEm: Date.now(), contas };
        cacheFinanceiroPedidosPorPeriodo.set(chave, novo);
        persistirCacheFinanceiroPedidosNoDisco(cacheFinanceiroPedidosPorPeriodo);
        return novo;
      })
      .catch((err) => {
        if (!cacheado) throw err;
        console.error(`[nomus] falha ao atualizar financeiro dos pedidos de ${chave}; mantendo cache anterior:`, err);
        return cacheado;
      })
      .finally(() => cacheFinanceiroPedidosEmAndamento.delete(chave));
    cacheFinanceiroPedidosEmAndamento.set(chave, emAndamento);
  }

  // A consulta de contas pode levar minutos por causa do rate limit do Nomus.
  // No carregamento normal, devolve imediatamente o cache disponível (ou
  // vazio na primeira vez) e deixa a varredura seguir em segundo plano.
  if (!aguardarPrimeiraConsulta) {
    if (!cacheado) {
      void emAndamento.catch((err) => console.error(`[nomus] falha ao carregar financeiro dos pedidos de ${chave}:`, err));
    }
    return { contas: cacheado?.contas ?? [], carregando: true };
  }

  const atualizado = cacheado ?? (await emAndamento);
  return { contas: atualizado.contas, carregando: false };
}

function chaveCodigoPedido(codigo?: string): string | null {
  const numero = codigo?.match(/\bPD\s*0*(\d+)\b/i)?.[1];
  return numero ? String(Number(numero)) : null;
}

function calcularRecebimentoDosPedidos(pedidos: Pedido[], contas: FinanceiroPedidoRaw[]): number {
  const codigos = new Set(pedidos.map((pedido) => chaveCodigoPedido(pedido.codigoPedido)).filter((codigo): codigo is string => codigo != null));
  return contas.reduce((total, conta) => {
    const codigo = chaveCodigoPedido(conta.descricaoLancamento);
    return codigo && codigos.has(codigo) ? total + Math.max(0, parseNum(conta.valorRecebido)) : total;
  }, 0);
}

export async function getRankingVendedores(
  periodo: Periodo,
  mes?: string,
  intervalo?: IntervaloVendas
): Promise<{ ranking: VendedorRanking[]; atualizadoEm: string }> {
  if (periodoEhFechamentoAgosto2026(periodo, mes, intervalo)) {
    return {
      ranking: rankingDoFechamentoAgosto2026(),
      atualizadoEm: ATUALIZADO_EM_FECHAMENTO_AGOSTO_2026,
    };
  }
  const [vendedores, pedidos] = await Promise.all([getVendedores(), getPedidosDoPeriodo(periodo, mes, intervalo)]);
  // O financeiro segue o mesmo padrão stale-while-revalidate: usa o último
  // cache disponível imediatamente e atualiza contas a receber em segundo
  // plano, sem segurar a renderização do ranking.
  const financeiro = await getFinanceiroDosPedidos(periodo, mes, pedidos, false, intervalo);
  const mapaVendedor = new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));

  const grupos = new Map<string, Pedido[]>();
  for (const pedido of pedidos) {
    const nome =
      pedido.idPessoaVendedor != null
        ? mapaVendedor.get(pedido.idPessoaVendedor) || `Vendedor #${pedido.idPessoaVendedor}`
        : '(sem vendedor)';
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome)!.push(pedido);
  }

  // Resolve uma única vez os produtos do período e identifica parafusos pela
  // descrição oficial do cadastro no Nomus. A busca não diferencia maiúsculas
  // e aceita singular/plural ("parafuso"/"parafusos").
  const idsProdutos = new Set<number>();
  for (const pedido of pedidos) {
    for (const item of pedido.itensPedido || []) {
      if (item.idProduto != null) idsProdutos.add(item.idProduto);
    }
  }
  const produtos = await Promise.all(
    Array.from(idsProdutos).map(async (id) => [id, await getProdutoPorId(id)] as const)
  );
  const idsParafusos = new Set(
    produtos
      .filter(([, produto]) => produto?.descricao?.toLocaleLowerCase('pt-BR').includes('parafuso'))
      .map(([id]) => id)
  );

  // Soma direto o "valorTotal" de cada pedido (campo pronto da API), sem
  // recalcular pelos itens — inclui os pedidos validados pela regra comercial.
  // Metros quadrados somam só os itens vendidos
  // na unidade M2 (chapas/placas); itens em outras unidades (kg, peça, etc.)
  // não entram nessa soma.
  const ranking: VendedorRanking[] = Array.from(grupos.entries()).map(([nome, peds]) => ({
    nome,
    pedidos: peds.length,
    valorTotal: peds.reduce((soma, p) => soma + parseNum(p.valorTotal), 0),
    metrosQuadrados: peds.reduce((soma, p) => soma + metrosQuadradosPedido(p), 0),
    pedidosParafusos: peds.filter((pedido) =>
      (pedido.itensPedido || []).some((item) => item.idProduto != null && idsParafusos.has(item.idProduto))
    ).length,
    quantidadeParafusos: peds.reduce(
      (total, pedido) => total + (pedido.itensPedido || [])
        .filter((item) => item.idProduto != null && idsParafusos.has(item.idProduto))
        .reduce((soma, item) => soma + parseNum(item.quantidade), 0),
      0
    ),
    valorParafusos: peds.reduce(
      (total, pedido) => total + (pedido.itensPedido || [])
        .filter((item) => item.idProduto != null && idsParafusos.has(item.idProduto))
        .reduce((soma, item) => soma + valorEstimadoItem(item), 0),
      0
    ),
    pedidosComFrete: peds.filter((pedido) => valorFretesEOutrosPedido(pedido) > 0).length,
    valorFrete: peds.reduce((soma, pedido) => soma + valorFretesEOutrosPedido(pedido), 0),
    ticketMedio: peds.length > 0
      ? peds.reduce((soma, pedido) => soma + parseNum(pedido.valorTotal), 0) / peds.length
      : 0,
    valorRecebido: calcularRecebimentoDosPedidos(peds, financeiro.contas),
  }));

  // Ordena por valor total desc, empate por nome asc.
  ranking.sort((a, b) => b.valorTotal - a.valorTotal || a.nome.localeCompare(b.nome));

  const atualizadoEm = Math.max(
    cacheVendedores?.atualizadoEm ?? 0,
    cachePedidosPorPeriodo.get(chavePedidos(periodo, mes, intervalo))?.atualizadoEm ?? Date.now()
  );

  return { ranking, atualizadoEm: new Date(atualizadoEm).toISOString() };
}

export async function getPedidosDoVendedor(
  periodo: Periodo,
  nomeVendedor: string,
  mes?: string,
  intervalo?: IntervaloVendas
): Promise<{ pedidos: PedidoVendedorDetalhe[]; atualizadoEm: string }> {
  if (periodoEhFechamentoAgosto2026(periodo, mes, intervalo)) {
    const vendedor = FECHAMENTO_VENDAS_AGOSTO_2026.find((item) => item.nome === nomeVendedor);
    return {
      pedidos: (vendedor?.pedidosCodigos ?? []).map((codigo, index) => ({
        id: -(index + 1),
        codigo,
        dataEmissao: 'Agosto/2026',
        quantidadeItens: 0,
        quantidadeParafusos: 0,
        valorRecebido: 0,
        valorPendente: 0,
        valorTotal: 0,
        valorFrete: 0,
      })),
      atualizadoEm: ATUALIZADO_EM_FECHAMENTO_AGOSTO_2026,
    };
  }
  const [vendedores, pedidos] = await Promise.all([getVendedores(), getPedidosDoPeriodo(periodo, mes, intervalo)]);
  const financeiro = await getFinanceiroDosPedidos(periodo, mes, pedidos, false, intervalo);
  const idsVendedor = new Set(
    vendedores
      .filter((vendedor) => (vendedor.nome || `Vendedor #${vendedor.id}`) === nomeVendedor)
      .map((vendedor) => vendedor.id)
  );

  const pedidosFiltrados = pedidos
    .filter((pedido) => pedido.idPessoaVendedor != null && idsVendedor.has(pedido.idPessoaVendedor));

  const idsProdutos = new Set<number>();
  for (const pedido of pedidosFiltrados) {
    for (const item of pedido.itensPedido || []) {
      if (item.idProduto != null) idsProdutos.add(item.idProduto);
    }
  }
  const produtos = await Promise.all(
    Array.from(idsProdutos).map(async (id) => [id, await getProdutoPorId(id)] as const)
  );
  const idsParafusos = new Set(
    produtos
      .filter(([, produto]) => produto?.descricao?.toLocaleLowerCase('pt-BR').includes('parafuso'))
      .map(([id]) => id)
  );

  const detalhes = pedidosFiltrados
    .map((pedido) => {
      const valorTotal = parseNum(pedido.valorTotal);
      const valorRecebido = calcularRecebimentoDosPedidos([pedido], financeiro.contas);
      return {
        id: pedido.id,
        codigo: pedido.codigoPedido || `Pedido #${pedido.id}`,
        dataEmissao: pedido.dataEmissao || '—',
        quantidadeItens: (pedido.itensPedido || []).length,
        quantidadeParafusos: (pedido.itensPedido || [])
          .filter((item) => item.idProduto != null && idsParafusos.has(item.idProduto))
          .reduce((total, item) => total + parseNum(item.quantidade), 0),
        valorRecebido,
        valorPendente: Math.max(0, valorTotal - valorRecebido),
        valorTotal,
        valorFrete: valorFretesEOutrosPedido(pedido),
      };
    })
    .sort((a, b) => (parseDataPedido(b.dataEmissao)?.getTime() ?? 0) - (parseDataPedido(a.dataEmissao)?.getTime() ?? 0));

  const atualizadoEm = cachePedidosPorPeriodo.get(chavePedidos(periodo, mes, intervalo))?.atualizadoEm ?? Date.now();
  return { pedidos: detalhes, atualizadoEm: new Date(atualizadoEm).toISOString() };
}

export interface PedidoParaComissao {
  id: number;
  codigo: string;
  dataEmissao: string; // aaaa-mm-dd
  vendedor: string;
  /** Id da loja do vendedor (src/data/vendedorLoja.ts); vazio se o vendedor não está em nenhuma loja. */
  loja: string;
  valorTotal: number;
  valorRecebido: number;
  quantidadeParafusos: number;
  valorParafusos: number;
  valorFrete: number;
}

// Recebimentos (GET /recebimentos): cada entrada de dinheiro lançada no financeiro do Nomus, com "Pedido PD 02529 - Parcela 1
// de 2" na descrição. É a fonte do "valor recebido" do fechamento de comissões (confere com o que o financeiro lança; as contas
// a receber ficam atrás quando a baixa demora). Lê desde alguns dias antes do mês — o pagamento pode ser lançado depois da
// emissão, nunca muito antes — e guarda só o que o cálculo usa. Depois da primeira leitura completa, cada atualização traz só
// o que mudou no Nomus desde a anterior (dataModificacao); uma releitura completa a cada 6 horas pega o que foi apagado/estornado.
interface RecebimentoDePedido {
  id: number;
  descricaoLancamento?: string;
  valorRecebido?: string | number;
}
interface CacheRecebimentos {
  atualizadoEm: number;
  varreduraCompletaEm: number;
  recebimentos: RecebimentoDePedido[];
}
const ARQUIVO_RECEBIMENTOS_COMISSOES = path.join(PASTA_CACHE_DISCO, 'comissoes-recebimentos.json');
const INTERVALO_VARREDURA_COMPLETA_RECEBIMENTOS_MS = 6 * 60 * 60 * 1000;
const TTL_RECEBIMENTOS_MES_FECHADO_MS = 6 * 60 * 60 * 1000;

function carregarCacheRecebimentosDoDisco(): Map<string, CacheRecebimentos> {
  try {
    const lido = JSON.parse(readFileSync(ARQUIVO_RECEBIMENTOS_COMISSOES, 'utf-8')) as Record<string, CacheRecebimentos>;
    // Formato antigo (sem varreduraCompletaEm): o que está guardado vale como leitura completa feita em atualizadoEm.
    return new Map(Object.entries(lido).map(([mes, c]) => [mes, { ...c, varreduraCompletaEm: c.varreduraCompletaEm ?? c.atualizadoEm }]));
  } catch {
    return new Map();
  }
}
const cacheRecebimentosPorMes = carregarCacheRecebimentosDoDisco();
const cacheRecebimentosEmAndamento = new Map<string, Promise<CacheRecebimentos>>();

/** Recebimentos que valem para os pedidos do mês. Espera a leitura terminar quando está vencida; mês fechado só relê a cada 6 horas. */
async function getRecebimentosDoMes(mes: string): Promise<RecebimentoDePedido[]> {
  const cacheado = cacheRecebimentosPorMes.get(mes);
  if (cacheado && periodoEhFechado(`mes:${mes}`) && Date.now() - cacheado.atualizadoEm < TTL_RECEBIMENTOS_MES_FECHADO_MS) return cacheado.recebimentos;

  let leitura = cacheRecebimentosEmAndamento.get(mes);
  if (!leitura) {
    const { baseUrl, apiKey } = getConfig();
    if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
    const primeiroDia = parseMesReferencia(mes);
    if (!primeiroDia) throw new Error('mes inválido');
    const inicioDaLeitura = Date.now();
    const completa = !cacheado || inicioDaLeitura - cacheado.varreduraCompletaEm > INTERVALO_VARREDURA_COMPLETA_RECEBIMENTOS_MS;
    const limiteMes = new Date(primeiroDia.getFullYear(), primeiroDia.getMonth(), primeiroDia.getDate() - 8, 23, 59, 59);
    // Incremental: o que mudou desde a última leitura (com 5 minutos de folga para não perder nada na virada).
    const queryIncremental = `dataModificacao>${formatarDataNomus(new Date((cacheado?.atualizadoEm ?? 0) - 5 * 60 * 1000))}`;
    const query = comFiltroEmpresa(completa ? `dataRecebimento>${formatarDataNomus(limiteMes)}` : queryIncremental);
    leitura = coletarTudo<RecebimentoDePedido & Record<string, unknown>>('recebimentos', baseUrl, apiKey, query)
      .then((lidos) => {
        const porId = new Map<number, RecebimentoDePedido>();
        if (!completa) for (const r of cacheado!.recebimentos) porId.set(r.id, r);
        for (const { id, descricaoLancamento, valorRecebido } of lidos) porId.set(id, { id, descricaoLancamento, valorRecebido });
        const novo: CacheRecebimentos = {
          atualizadoEm: inicioDaLeitura,
          varreduraCompletaEm: completa ? inicioDaLeitura : cacheado!.varreduraCompletaEm,
          recebimentos: [...porId.values()],
        };
        cacheRecebimentosPorMes.set(mes, novo);
        try {
          mkdirSync(PASTA_CACHE_DISCO, { recursive: true });
          writeFileSync(ARQUIVO_RECEBIMENTOS_COMISSOES, JSON.stringify(Object.fromEntries(cacheRecebimentosPorMes)), 'utf-8');
        } catch (err) {
          console.error('[nomus] falha ao persistir os recebimentos das comissões:', err);
        }
        return novo;
      })
      .finally(() => cacheRecebimentosEmAndamento.delete(mes));
    cacheRecebimentosEmAndamento.set(mes, leitura);
  }
  return (await leitura).recebimentos;
}

export interface PedidosDasComissoes {
  pedidos: PedidoParaComissao[];
  /** Todos os vendedores do Nomus que têm loja (para a tela listar também quem não vendeu no mês). */
  vendedores: Array<{ nome: string; loja: string }>;
}

// Pedidos de todas as lojas num mês (emitidos nele, Liberados ou Atendidos — a mesma regra do Ranking de Vendedores), com
// o que o fechamento de comissões usa: valor recebido (recebimentos), parafusos e frete ("Fretes e Outros"). LÊ DE VERDADE
// no Nomus (pode levar minutos com o limite de requisições): quem chama (comissoesFabrica.ts) roda isto em segundo plano e
// guarda o resultado, a tela nunca espera por aqui.
export async function lerPedidosParaComissao(mes: string): Promise<PedidosDasComissoes> {
  // Pedidos do mês: se o que está guardado venceu, relê e espera a leitura nova (mês fechado nunca relê).
  const chave = chavePedidos('mes', mes);
  await getPedidosBrutosDoPeriodo('mes', mes, undefined, 0);
  await cachePedidosEmAndamento.get(chave)?.catch(() => undefined);

  const [vendedores, todos, recebimentos] = await Promise.all([getVendedores(), getPedidosDoPeriodo('mes', mes), getRecebimentosDoMes(mes)]);
  const nomes = new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));
  const pedidos = todos.filter((pedido) => pedido.idPessoaVendedor != null && nomes.has(pedido.idPessoaVendedor));

  const recebidoPorPedido = new Map<string, number>();
  for (const recebimento of recebimentos) {
    const codigo = chaveCodigoPedido(recebimento.descricaoLancamento);
    if (codigo) recebidoPorPedido.set(codigo, (recebidoPorPedido.get(codigo) ?? 0) + Math.max(0, parseNum(recebimento.valorRecebido)));
  }

  const idsProdutos = new Set<number>();
  for (const pedido of pedidos) for (const item of pedido.itensPedido || []) if (item.idProduto != null) idsProdutos.add(item.idProduto);
  const produtos = await Promise.all(Array.from(idsProdutos).map(async (id) => [id, await getProdutoPorId(id)] as const));
  const idsParafusos = new Set(produtos.filter(([, produto]) => produto?.descricao?.toLocaleLowerCase('pt-BR').includes('parafuso')).map(([id]) => id));
  const itensDeParafuso = (pedido: Pedido) => (pedido.itensPedido || []).filter((item) => item.idProduto != null && idsParafusos.has(item.idProduto));

  const pad = (n: number) => String(n).padStart(2, '0');
  const detalhes = pedidos.flatMap((pedido): PedidoParaComissao[] => {
    const emissao = dataEmissaoPedido(pedido.dataEmissao);
    const dataIso = emissao ? `${emissao.getFullYear()}-${pad(emissao.getMonth() + 1)}-${pad(emissao.getDate())}` : '';
    if (!dataIso.startsWith(mes)) return []; // só os emitidos no próprio mês
    const nomeVendedor = nomes.get(pedido.idPessoaVendedor as number) as string;
    return [{
      id: pedido.id,
      codigo: pedido.codigoPedido || `Pedido #${pedido.id}`,
      dataEmissao: dataIso,
      vendedor: nomeVendedor,
      loja: lojaDoVendedor(nomeVendedor) ?? '',
      valorTotal: parseNum(pedido.valorTotal),
      valorRecebido: recebidoPorPedido.get(chaveCodigoPedido(pedido.codigoPedido) ?? '') ?? 0,
      quantidadeParafusos: itensDeParafuso(pedido).reduce((total, item) => total + parseNum(item.quantidade), 0),
      valorParafusos: itensDeParafuso(pedido).reduce((total, item) => total + valorEstimadoItem(item), 0),
      valorFrete: valorFretesEOutrosPedido(pedido),
    }];
  });

  const doNomus = new Map<string, { nome: string; loja: string }>();
  for (const vendedor of vendedores) {
    const loja = vendedor.nome ? lojaDoVendedor(vendedor.nome) : undefined;
    if (vendedor.nome && loja) doNomus.set(vendedor.nome, { nome: vendedor.nome, loja });
  }
  return { pedidos: detalhes, vendedores: [...doNomus.values()] };
}

// Agregação compartilhada por getResumoVendas (todos os pedidos do período)
// e getResumoVendasPorLoja (só os pedidos dos vendedores daquela loja) —
// mesmo cálculo, o que muda é só o subconjunto de pedidos recebido.
async function montarResumoDePedidos(
  pedidos: Pedido[],
  unidades: Map<number, string>,
  atualizadoEm: number,
  contasFinanceiras: FinanceiroPedidoRaw[] = [],
  financeiroPedidosCarregando = false
): Promise<ResumoVendas> {
  const totalVendas = pedidos.reduce((soma, p) => soma + parseNum(p.valorTotal), 0);
  const valorRecebidoPedidos = calcularRecebimentoDosPedidos(pedidos, contasFinanceiras);
  const valorPendentePedidos = Math.max(0, totalVendas - valorRecebidoPedidos);
  const totalPedidos = pedidos.length;
  const totalMetrosQuadrados = pedidos.reduce((soma, p) => soma + metrosQuadradosPedido(p), 0);
  const vendedoresAtivos = new Set(
    pedidos.map((p) => p.idPessoaVendedor).filter((id): id is number => id != null)
  ).size;

  // Agrupa por produto (não dá pra usar o valorTotal do pedido aqui, já que
  // um pedido pode ter vários produtos) — calcula o valor de cada item.
  const gruposProduto = new Map<number, { valor: number; quantidade: number; idUnidadeMedida?: number }>();
  for (const pedido of pedidos) {
    for (const item of pedido.itensPedido || []) {
      if (item.idProduto == null) continue;
      const atual = gruposProduto.get(item.idProduto) ?? {
        valor: 0,
        quantidade: 0,
        idUnidadeMedida: item.idUnidadeMedida,
      };
      atual.valor += valorEstimadoItem(item);
      atual.quantidade += parseNum(item.quantidade);
      gruposProduto.set(item.idProduto, atual);
    }
  }

  const todosOrdenados = Array.from(gruposProduto.entries()).sort((a, b) => b[1].valor - a[1].valor);

  // Resolve os nomes em paralelo (cada um já cacheado por id — ver
  // getProdutoPorId) em vez de um por vez, pra não somar a latência de rede
  // de dezenas de produtos distintos.
  const produtos: ProdutoRanking[] = await Promise.all(
    todosOrdenados.map(async ([idProduto, dados]) => {
      const produto = await getProdutoPorId(idProduto);
      return {
        nome: produto?.descricao || `Produto #${idProduto}`,
        valorTotal: dados.valor,
        quantidade: dados.quantidade,
        unidade: dados.idUnidadeMedida != null ? unidades.get(dados.idUnidadeMedida) || '' : '',
      };
    })
  );

  const totalValorParafusos = produtos
    .filter((produto) => produto.nome.toLocaleLowerCase('pt-BR').includes('parafuso'))
    .reduce((total, produto) => total + produto.valorTotal, 0);
  const totalFrete = pedidos.reduce((total, pedido) => total + valorFretesEOutrosPedido(pedido), 0);

  return {
    totalVendas,
    totalValorParafusos,
    totalFrete,
    valorRecebidoPedidos,
    valorPendentePedidos,
    financeiroPedidosCarregando,
    totalPedidos,
    totalMetrosQuadrados,
    vendedoresAtivos,
    produtos,
    atualizadoEm: new Date(atualizadoEm).toISOString(),
  };
}

async function obterResumoVendasCacheado(
  chave: string,
  calcular: () => Promise<ResumoVendas>
): Promise<ResumoVendas> {
  const cacheado = cacheResumosVendas.get(chave);
  const resumoProvisorio = cacheado?.resumo.financeiroPedidosCarregando === true;
  if (cacheado && !resumoProvisorio && Date.now() - cacheado.geradoEm < CACHE_RESUMO_VENDAS_TTL_MS) {
    return cacheado.resumo;
  }

  let emAndamento = cacheResumosVendasEmAndamento.get(chave);
  if (!emAndamento) {
    emAndamento = calcular()
      .then((resumo) => {
        cacheResumosVendas.set(chave, { geradoEm: Date.now(), resumo });
        persistirCacheResumosVendasNoDisco(cacheResumosVendas);
        return resumo;
      })
      .finally(() => cacheResumosVendasEmAndamento.delete(chave));
    cacheResumosVendasEmAndamento.set(chave, emAndamento);
  }

  // Stale-while-revalidate vale apenas para snapshots completos. Um resumo
  // provisório (financeiro ainda carregando) aguarda a nova montagem para não
  // manter Recebido/Falta receber em zero depois de as contas ficarem prontas.
  if (cacheado && !resumoProvisorio) {
    void emAndamento.catch((err) =>
      console.error(`[nomus] falha ao atualizar resumo ${chave}; mantendo último cache:`, err)
    );
    return cacheado.resumo;
  }

  return emAndamento;
}

export async function getResumoVendas(periodo: Periodo, mes?: string, aguardarFinanceiro = false, intervalo?: IntervaloVendas): Promise<ResumoVendas> {
  if (periodoEhFechamentoAgosto2026(periodo, mes, intervalo)) {
    return resumoDoFechamentoAgosto2026();
  }
  const chavePeriodo = chavePedidos(periodo, mes, intervalo);
  return obterResumoVendasCacheado(`geral:${chavePeriodo}`, async () => {
    const [pedidos, unidades] = await Promise.all([getPedidosDoPeriodo(periodo, mes, intervalo), getUnidadesMedida()]);
    const financeiro = await getFinanceiroDosPedidos(periodo, mes, pedidos, aguardarFinanceiro, intervalo);
    const atualizadoEm = Math.max(
      cachePedidosPorPeriodo.get(chavePeriodo)?.atualizadoEm ?? 0,
      cacheFinanceiroPedidosPorPeriodo.get(chavePeriodo)?.atualizadoEm ?? 0,
    ) || Date.now();
    return montarResumoDePedidos(pedidos, unidades, atualizadoEm, financeiro.contas, financeiro.carregando);
  });
}

// Mesmo resumo de getResumoVendas, mas só com os pedidos dos vendedores
// vinculados a uma loja (ver src/data/vendedorLoja.ts) — pedido explícito
// da GFERRO pra ver as vendas de cada unidade separadamente.
export async function getResumoVendasPorLoja(periodo: Periodo, lojaId: string, mes?: string, intervalo?: IntervaloVendas): Promise<ResumoVendas> {
  if (periodoEhFechamentoAgosto2026(periodo, mes, intervalo)) {
    return resumoDoFechamentoAgosto2026(lojaId);
  }
  const chavePeriodo = chavePedidos(periodo, mes, intervalo);
  return obterResumoVendasCacheado(`loja:${lojaId}:${chavePeriodo}`, async () => {
    const [pedidos, unidades, vendedores] = await Promise.all([
      getPedidosDoPeriodo(periodo, mes, intervalo),
      getUnidadesMedida(),
      getVendedores(),
    ]);
    const mapaVendedor = new Map(vendedores.map((v) => [v.id, v.nome || `Vendedor #${v.id}`]));
    const pedidosDaLoja = pedidos.filter((p) => {
      if (p.idPessoaVendedor == null) return false;
      const nome = mapaVendedor.get(p.idPessoaVendedor);
      return nome != null && lojaDoVendedor(nome) === lojaId;
    });
    const financeiro = await getFinanceiroDosPedidos(periodo, mes, pedidos, false, intervalo);
    const atualizadoEm = Math.max(
      cachePedidosPorPeriodo.get(chavePeriodo)?.atualizadoEm ?? 0,
      cacheFinanceiroPedidosPorPeriodo.get(chavePeriodo)?.atualizadoEm ?? 0,
    ) || Date.now();
    return montarResumoDePedidos(pedidosDaLoja, unidades, atualizadoEm, financeiro.contas, financeiro.carregando);
  });
}

/**
 * Refaz e persiste o resumo geral e os resumos de todas as unidades usando o
 * cache mais novo de pedidos. O snapshot anterior permanece disponível para
 * os usuários enquanto o novo é montado, mas esta função só conclui depois
 * que produtos, quantidades, valores e preços médios foram recalculados.
 */
export async function atualizarResumosVendas(
  periodo: Periodo,
  mes?: string,
  intervalo?: IntervaloVendas
): Promise<{ resumo: ResumoVendas; resumosLojas: Record<string, ResumoVendas> }> {
  const chavePeriodo = chavePedidos(periodo, mes, intervalo);
  const chavesResumo = [
    `geral:${chavePeriodo}`,
    ...LOJAS.map((loja) => `loja:${loja.id}:${chavePeriodo}`),
  ];

  // Se uma remontagem anterior ainda estiver rodando, deixe-a terminar antes
  // de iniciar a obrigatória com o conjunto novo de pedidos.
  await Promise.allSettled(
    chavesResumo
      .map((chave) => cacheResumosVendasEmAndamento.get(chave))
      .filter((promessa): promessa is Promise<ResumoVendas> => promessa !== undefined)
  );

  // Expira logicamente sem apagar: obterResumoVendasCacheado continua
  // devolvendo esse último dado pronto para qualquer requisição concorrente.
  for (const chave of chavesResumo) {
    const cacheado = cacheResumosVendas.get(chave);
    if (cacheado) cacheado.geradoEm = 0;
  }

  await Promise.all([
    getResumoVendas(periodo, mes, false, intervalo),
    ...LOJAS.map((loja) => getResumoVendasPorLoja(periodo, loja.id, mes, intervalo)),
  ]);

  // As chamadas acima devolvem o snapshot antigo imediatamente e iniciam a
  // remontagem. Aqui aguardamos essas Promises para garantir a persistência
  // dos dados de produto antes de encerrar o ciclo automático.
  await Promise.all(
    chavesResumo
      .map((chave) => cacheResumosVendasEmAndamento.get(chave))
      .filter((promessa): promessa is Promise<ResumoVendas> => promessa !== undefined)
  );

  const resumo = cacheResumosVendas.get(`geral:${chavePeriodo}`)?.resumo;
  if (!resumo) throw new Error(`Resumo geral não foi gerado para ${chavePeriodo}`);

  const resumosLojas = Object.fromEntries(LOJAS.map((loja) => {
    const resumoLoja = cacheResumosVendas.get(`loja:${loja.id}:${chavePeriodo}`)?.resumo;
    if (!resumoLoja) throw new Error(`Resumo da loja ${loja.id} não foi gerado para ${chavePeriodo}`);
    return [loja.id, resumoLoja] as const;
  }));

  return { resumo, resumosLojas };
}

export async function getComparativoMensalVendas(mesBase?: string): Promise<{ meses: ComparativoMensalVendasItem[]; atualizadoEm: string }> {
  const hoje = new Date();
  const base = mesBase && /^\d{4}-\d{2}$/.test(mesBase)
    ? parseMesReferencia(mesBase)!
    : new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const referencias = [
    new Date(base.getFullYear(), base.getMonth() - 1, 1),
    new Date(base.getFullYear(), base.getMonth(), 1),
  ];
  const nomesMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  const resumos = await Promise.all(
    referencias.map(async (referencia) => {
      const chaveMes = `${referencia.getFullYear()}-${String(referencia.getMonth() + 1).padStart(2, '0')}`;
      const resumo = await getResumoVendas('mes', chaveMes);
      return {
        mes: chaveMes,
        rotulo: `${nomesMeses[referencia.getMonth()]}/${String(referencia.getFullYear()).slice(-2)}`,
        totalVendas: resumo.totalVendas,
        totalPedidos: resumo.totalPedidos,
        vendedoresAtivos: resumo.vendedoresAtivos,
        ticketMedio: resumo.totalPedidos > 0 ? resumo.totalVendas / resumo.totalPedidos : 0,
        valorRecebido: resumo.valorRecebidoPedidos,
        valorPendente: resumo.valorPendentePedidos,
        totalValorParafusos: resumo.totalValorParafusos,
        totalFrete: resumo.totalFrete,
        financeiroCarregando: resumo.financeiroPedidosCarregando,
      } satisfies ComparativoMensalVendasItem;
    })
  );

  const atualizadoEm = Math.max(...resumos.map((item) =>
    cachePedidosPorPeriodo.get(`mes:${item.mes}`)?.atualizadoEm ?? 0
  ));
  return { meses: resumos, atualizadoEm: new Date(atualizadoEm || Date.now()).toISOString() };
}

/** Atualização rápida usada pela tela de ranking: não espera produtos, unidades nem financeiro. */
export async function atualizarRankingVendas(
  periodo: Periodo,
  mes?: string,
  intervalo?: IntervaloVendas
): Promise<{ ranking: VendedorRanking[]; atualizadoEm: string }> {
  const chave = chavePedidos(periodo, mes, intervalo);
  const atualizacoesEmAndamento: Promise<unknown>[] = [];
  const pedidosEmAndamento = cachePedidosEmAndamento.get(chave);
  if (pedidosEmAndamento) atualizacoesEmAndamento.push(pedidosEmAndamento);
  if (cacheVendedoresEmAndamento) atualizacoesEmAndamento.push(cacheVendedoresEmAndamento);
  await Promise.allSettled(atualizacoesEmAndamento);

  cachePedidosPorPeriodo.delete(chave);
  cacheVendedores = null;
  return getRankingVendedores(periodo, mes, intervalo);
}

/**
 * Descarta os caches compartilhados do módulo e só conclui depois de buscar
 * novamente os dados no Nomus. Diferentemente de recarregar a página, esta
 * operação ignora o TTL e também funciona para meses já encerrados.
 */
export async function atualizarDadosVendas(periodo: Periodo, mes?: string, intervalo?: IntervaloVendas): Promise<{
  ranking: VendedorRanking[];
  resumo: ResumoVendas;
  resumosLojas: Record<string, ResumoVendas>;
  atualizadoEm: string;
}> {
  const chave = chavePedidos(periodo, mes, intervalo);

  // Se já houver uma consulta antiga em andamento, deixe-a terminar antes de
  // iniciar a atualização forçada para não reaproveitar aquela Promise.
  const atualizacoesEmAndamento: Promise<unknown>[] = [];
  const pedidosEmAndamento = cachePedidosEmAndamento.get(chave);
  if (pedidosEmAndamento) atualizacoesEmAndamento.push(pedidosEmAndamento);
  if (cacheVendedoresEmAndamento) atualizacoesEmAndamento.push(cacheVendedoresEmAndamento);
  if (cacheUnidadesEmAndamento) atualizacoesEmAndamento.push(cacheUnidadesEmAndamento);
  await Promise.allSettled(atualizacoesEmAndamento);

  cachePedidosPorPeriodo.delete(chave);
  cacheFinanceiroPedidosPorPeriodo.delete(chave);
  invalidarCacheResumosVendasDoPeriodo(chave);
  cacheVendedores = null;
  cacheUnidades = null;

  const [{ ranking, atualizadoEm }, resumo] = await Promise.all([
    getRankingVendedores(periodo, mes, intervalo),
    getResumoVendas(periodo, mes, true, intervalo),
  ]);

  // A atualização forçada invalida todos os snapshots do período. Recria
  // também os resumos de TODAS as unidades antes de concluir, evitando que
  // apenas as lojas já abertas no navegador tenham cache disponível.
  const resumosLojas = Object.fromEntries(await Promise.all(
    LOJAS.map(async (loja) => [
      loja.id,
      await getResumoVendasPorLoja(periodo, loja.id, mes, intervalo),
    ] as const)
  ));

  return { ranking, resumo, resumosLojas, atualizadoEm };
}

// ================== Financeiro (Contas a Pagar/Receber) ==================

interface ContaFinanceiraRaw {
  id: number;
  idPessoa?: number;
  nomePessoa?: string;
  classificacao?: string;
  nomeClassificacao?: string;
  dataVencimento: string;
  // Data em que a empresa programou pagar de fato — normalmente igual à
  // dataVencimento, mas pode ser adiada (ex.: fornecedor combinou pagar
  // depois do vencimento contratual). Contas a pagar usam essa data pro
  // calendário, não a dataVencimento (pedido da GFERRO).
  dataAgendamento?: string;
  dataCompetencia?: string;
  dataBaixa?: string;
  saldoReceber?: string | number;
  valorReceber?: string | number;
  // Valor efetivamente liquidado dessa conta — já vem positivo dos dois lados
  // (contasReceber E contasPagar), mesmo com valorReceber negativo em contasPagar.
  valorRecebido?: string | number;
  status: boolean; // true = já baixada/quitada
}

// GET /recebimentos — registro ATÔMICO de cada entrada de dinheiro (uma
// parcela, um PIX, uma baixa parcial), diferente de contasReceber (que é a
// conta como um todo, podendo levar várias baixas até quitar). É a fonte
// oficial de "dinheiro recebido" pedida pela GFERRO — nomeClassificacaoFinanceira
// já vem resolvido, sem precisar do catálogo estático em classificacoesFinanceiras.ts.
interface RecebimentoRaw {
  id: number;
  idContaReceber?: number;
  idPessoa?: number;
  nomePessoa?: string;
  idClassificacaoFinanceira?: number;
  nomeClassificacaoFinanceira?: string;
  dataRecebimento: string; // "DD/MM/AAAA HH:mm:ss"
  valorRecebido?: string | number;
}

// GET /pagamentos — mesma ideia de /recebimentos, do lado de contas a pagar:
// registro ATÔMICO de cada saída de dinheiro (uma parcela, um PIX), em vez
// da conta como um todo. Fonte oficial de "dinheiro pago" (Saiu do Caixa).
interface PagamentoRaw {
  id: number;
  idContaPagar?: number;
  idPessoa?: number;
  nomePessoa?: string;
  idClassificacaoFinanceira?: number;
  nomeClassificacaoFinanceira?: string;
  dataPagamento: string; // "DD/MM/AAAA HH:mm:ss"
  valorPago?: string | number;
}

function recebimentoParaConcluida(r: RecebimentoRaw): ContaConcluida {
  return {
    id: String(r.id),
    tipo: 'receber',
    pessoa: r.nomePessoa || `Cliente #${r.idPessoa ?? r.id}`,
    categoria: r.nomeClassificacaoFinanceira || 'Sem classificação',
    grupo: r.nomeClassificacaoFinanceira ? grupoDaClassificacaoPorNome(r.nomeClassificacaoFinanceira) : undefined,
    valor: parseNum(r.valorRecebido),
    dataBaixa: r.dataRecebimento.split(' ')[0],
  };
}

function pagamentoParaConcluida(p: PagamentoRaw): ContaConcluida {
  return {
    id: String(p.id),
    tipo: 'pagar',
    pessoa: p.nomePessoa || `Fornecedor #${p.idPessoa ?? p.id}`,
    categoria: p.nomeClassificacaoFinanceira || 'Sem classificação',
    grupo: p.nomeClassificacaoFinanceira ? grupoDaClassificacaoPorNome(p.nomeClassificacaoFinanceira) : undefined,
    valor: parseNum(p.valorPago),
    dataBaixa: p.dataPagamento.split(' ')[0],
  };
}

function calcularTotaisAbertos(contasReceber: ContaReceber[], contasPagar: ContaPagar[]) {
  const totalReceber = contasReceber.reduce((soma, c) => soma + c.valor, 0);
  const totalPagar = contasPagar.reduce((soma, c) => soma + c.valor, 0);
  const valorVencidoReceber = contasReceber
    .filter((c) => c.status === 'Vencida')
    .reduce((soma, c) => soma + c.valor, 0);
  const inadimplencia = totalReceber > 0 ? (valorVencidoReceber / totalReceber) * 100 : 0;
  return { totalReceber, totalPagar, valorVencidoReceber, inadimplencia };
}

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// "dd/mm/aaaa" ou "dd/mm/aaaa HH:mm:ss" -> Date local (formato BR usado em
// dataVencimento/dataCompetencia/dataRecebimento/dataPagamento).
function parseDataBrApi(data: string): Date {
  const [dataParte] = data.split(' ');
  const [dia, mes, ano] = dataParte.split('/').map(Number);
  return new Date(ano, mes - 1, dia);
}

function mesmoMes(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

// Mesmo truque de ">"/"<" um dia fora do intervalo que periodoParaQuery usa
// pra pedidos, só que genérico pra qualquer campo de data.
function intervaloQuery(campo: string, inicio: Date, fim: Date): string {
  const antesDoInicio = new Date(inicio);
  antesDoInicio.setDate(antesDoInicio.getDate() - 1);
  antesDoInicio.setHours(23, 59, 59, 0);

  const depoisDoFim = new Date(fim);
  depoisDoFim.setDate(depoisDoFim.getDate() + 1);
  depoisDoFim.setHours(0, 0, 0, 0);

  return `${campo}>${formatarDataNomus(antesDoInicio)};${campo}<${formatarDataNomus(depoisDoFim)}`;
}

function classificarStatusReceber(dataVencimento: Date, hoje0h: Date): 'Em Dia' | 'A Vencer' | 'Vencida' {
  const diffDias = Math.round((dataVencimento.getTime() - hoje0h.getTime()) / 86_400_000);
  if (diffDias < 0) return 'Vencida';
  if (diffDias <= 7) return 'A Vencer';
  return 'Em Dia';
}

function classificarStatusPagar(dataVencimento: Date, hoje0h: Date): 'Agendada' | 'A Vencer' | 'Vencida' {
  const diffDias = Math.round((dataVencimento.getTime() - hoje0h.getTime()) / 86_400_000);
  if (diffDias < 0) return 'Vencida';
  if (diffDias <= 7) return 'A Vencer';
  return 'Agendada';
}

// Tradução de código de classificação -> nome/grupo vem da tabela estática em
// src/data/classificacoesFinanceiras.ts (catálogo oficial passado pelo
// usuário), não mais de um "dicionário aprendido" via buscas extras no
// Nomus — isso removeu 4 varreduras paginadas do carregamento de cada mês.

interface CacheResumoFinanceiro {
  atualizadoEm: number;
  resumo: ResumoFinanceiro;
}

// O resumo financeiro é caro (5 varreduras paginadas) e essa API é
// compartilhada com outros apps da GFERRO (ver comentário no .env) — cache
// mais longo que o de vendas pra não martelar a instância a cada refresh de tela.
const CACHE_TTL_FINANCEIRO_MS = 10 * 60 * 1000;

// Meses de histórico pro fluxo de caixa (recebimentos/pagamentos reais).
// 3 meses já dá volume alto o suficiente pra essa GFERRO (centenas de
// lançamentos/mês) — 6 meses chegava a estourar a paginação e demorar minutos.
const MESES_FLUXO_CAIXA = 3;

// Uma entrada de cache por mês selecionado no filtro — trocar de mês custa uma
// varredura nova completa (a API não permite "saldo como estava em tal data"),
// então cada mês fica em cache separado por CACHE_TTL_FINANCEIRO_MS.
const cacheResumoFinanceiroPorMes = carregarCacheResumosDoDisco();
const cacheResumoFinanceiroEmAndamentoPorMes = new Map<string, Promise<CacheResumoFinanceiro>>();

function chaveMes(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function montarResumoFinanceiro(mesReferencia: Date): Promise<ResumoFinanceiro> {
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) {
    throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');
  }

  console.log(`[nomus] montando resumo financeiro de ${chaveMes(mesReferencia)}...`);
  const inicioResumo = Date.now();
  const hoje = new Date();
  const hoje0h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const inicioMesAtual = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth(), 1);
  const inicioMesAnterior = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth() - 1, 1);
  const inicioJanelaFluxoCaixa = new Date(
    mesReferencia.getFullYear(),
    mesReferencia.getMonth() - (MESES_FLUXO_CAIXA - 1),
    1
  );
  // Não faz sentido pedir além de hoje (mês selecionado pode ser o corrente,
  // parcial) nem além do último dia do mês selecionado (mês passado, fechado).
  const fimDoMesSelecionado = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth() + 1, 0);
  const fimJanela = fimDoMesSelecionado > hoje ? hoje : fimDoMesSelecionado;

  // Sequencial, NÃO em paralelo: a instância do Nomus (compartilhada com
  // outros apps da GFERRO) esporadicamente devolve 400 em vez de 429 quando
  // recebe várias varreduras paginadas pesadas ao mesmo tempo — confirmado
  // testando isoladamente (cada request sozinho funciona, só falha sob carga
  // concorrente). Mais lento, mas confiável.
  const abertoReceber = await coletarTudo<ContaFinanceiraRaw>('contasReceber', baseUrl, apiKey, comFiltroEmpresa('status=false'));
  const abertoPagar = await coletarTudo<ContaFinanceiraRaw>('contasPagar', baseUrl, apiKey, comFiltroEmpresa('status=false'));
  const competenciaReceber = await coletarTudo<ContaFinanceiraRaw>(
    'contasReceber',
    baseUrl,
    apiKey,
    comFiltroEmpresa(intervaloQuery('dataCompetencia', inicioMesAnterior, fimJanela))
  );
  // Dinheiro RECEBIDO e PAGO (Entrou/Saiu do Caixa, fluxo de caixa): usa
  // /recebimentos e /pagamentos, não "dataBaixa" em contasReceber/contasPagar
  // — pedido explícito da GFERRO. São os registros ATÔMICOS de cada
  // movimentação (uma parcela, um PIX), então uma conta paga em 3 vezes
  // aparece como 3 lançamentos datados corretamente, em vez de uma baixa só
  // na conta inteira. TODA consulta filtra idEmpresa — essa instância do
  // Nomus é compartilhada com outra empresa ("Constelha").
  const recebimentos = await coletarTudo<RecebimentoRaw>(
    'recebimentos',
    baseUrl,
    apiKey,
    comFiltroEmpresa(intervaloQuery('dataRecebimento', inicioJanelaFluxoCaixa, fimJanela))
  );
  const pagamentos = await coletarTudo<PagamentoRaw>(
    'pagamentos',
    baseUrl,
    apiKey,
    comFiltroEmpresa(intervaloQuery('dataPagamento', inicioJanelaFluxoCaixa, fimJanela))
  );

  const contasReceber: ContaReceber[] = abertoReceber.map((c) => ({
    id: String(c.id),
    cliente: c.nomePessoa || `Cliente #${c.idPessoa ?? c.id}`,
    categoria:
      (c.classificacao && nomeClassificacaoFinanceira(c.classificacao)) ||
      c.nomeClassificacao ||
      c.classificacao ||
      'Sem classificação',
    grupo: c.classificacao ? grupoDaClassificacao(c.classificacao) : undefined,
    valor: parseNum(c.saldoReceber),
    vencimento: c.dataVencimento.split(' ')[0],
    status: classificarStatusReceber(parseDataBrApi(c.dataVencimento), hoje0h),
  }));

  const contasPagar: ContaPagar[] = abertoPagar.map((c) => {
    // Contas a pagar usam a data de AGENDAMENTO (quando a empresa programou
    // pagar de fato), não a de vencimento contratual — pedido explícito da
    // GFERRO. Cai pra dataVencimento só se a Nomus não trouxer agendamento.
    const dataBase = c.dataAgendamento || c.dataVencimento;
    return {
      id: String(c.id),
      fornecedor: c.nomePessoa || `Fornecedor #${c.idPessoa ?? c.id}`,
      categoria:
        (c.classificacao && nomeClassificacaoFinanceira(c.classificacao)) ||
        c.nomeClassificacao ||
        c.classificacao ||
        'Sem classificação',
      grupo: c.classificacao ? grupoDaClassificacao(c.classificacao) : undefined,
      // saldoReceber vem negativo em contas a pagar (é o mesmo campo da API pros dois tipos).
      valor: Math.abs(parseNum(c.saldoReceber)),
      vencimento: dataBase.split(' ')[0],
      status: classificarStatusPagar(parseDataBrApi(dataBase), hoje0h),
    };
  });

  // Reaproveita recebimentos/pagamentos (já buscados pra montar o fluxoCaixa
  // abaixo) filtrando só o mês selecionado — nenhuma chamada extra ao Nomus.
  const contasConcluidas: ContaConcluida[] = [
    ...recebimentos
      .filter((r) => mesmoMes(parseDataBrApi(r.dataRecebimento), inicioMesAtual))
      .map(recebimentoParaConcluida),
    ...pagamentos
      .filter((p) => mesmoMes(parseDataBrApi(p.dataPagamento), inicioMesAtual))
      .map(pagamentoParaConcluida),
  ];

  const { totalReceber, totalPagar, valorVencidoReceber, inadimplencia } = calcularTotaisAbertos(contasReceber, contasPagar);

  // Faturamento = valorReceber (não o saldo em aberto) de tudo que foi gerado
  // na competência do mês, recebido ou não — reconhecimento contábil da
  // receita, diferente do "totalReceber" acima (que é só o saldo pendente).
  let faturamentoMesAtual = 0;
  let faturamentoMesAnterior = 0;
  for (const c of competenciaReceber) {
    if (!c.dataCompetencia) continue;
    const competencia = parseDataBrApi(c.dataCompetencia);
    const valor = parseNum(c.valorReceber);
    if (mesmoMes(competencia, inicioMesAtual)) faturamentoMesAtual += valor;
    else if (mesmoMes(competencia, inicioMesAnterior)) faturamentoMesAnterior += valor;
  }
  const variacaoFaturamento =
    faturamentoMesAnterior > 0 ? ((faturamentoMesAtual - faturamentoMesAnterior) / faturamentoMesAnterior) * 100 : 0;

  const fluxoCaixa: FluxoCaixaMes[] = [];
  for (let i = MESES_FLUXO_CAIXA - 1; i >= 0; i--) {
    const refMes = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth() - i, 1);
    const receitas = recebimentos
      .filter((r) => mesmoMes(parseDataBrApi(r.dataRecebimento), refMes))
      .reduce((soma, r) => soma + parseNum(r.valorRecebido), 0);
    const despesas = pagamentos
      .filter((p) => mesmoMes(parseDataBrApi(p.dataPagamento), refMes))
      .reduce((soma, p) => soma + parseNum(p.valorPago), 0);
    fluxoCaixa.push({ mes: MESES_ABREV[refMes.getMonth()], receitas, despesas });
  }

  // Recebido - Pago do mês corrente (último item do fluxoCaixa) — movimentação
  // de caixa real, NÃO o saldo bancário (o Nomus não expõe saldo de conta
  // bancária via API, só o cadastro da conta em /contasBancarias).
  const mesCorrente = fluxoCaixa[fluxoCaixa.length - 1];
  const saldoMes = mesCorrente.receitas - mesCorrente.despesas;

  console.log(`[nomus] resumo de ${chaveMes(mesReferencia)} pronto em ${((Date.now() - inicioResumo) / 1000).toFixed(1)}s`);
  return {
    mesReferencia: chaveMes(mesReferencia),
    faturamentoMes: faturamentoMesAtual,
    variacaoFaturamento,
    totalReceber,
    totalPagar,
    saldoMes,
    valorVencidoReceber,
    inadimplencia,
    fluxoCaixa,
    contasReceber,
    contasPagar,
    contasConcluidas,
    atualizadoEm: new Date().toISOString(),
  };
}

// A varredura completa leva vários minutos (limite de requisições do Nomus) e
// só reinicia depois do TTL, então uma conta paga agora poderia seguir como
// "em aberto" (vermelha) por 20+ minutos. Esta atualização rápida olha só as
// baixas dos últimos dias (poucas páginas), confere no Nomus a situação atual
// das contas que elas quitaram e corrige o cache do mês corrente na hora.
const INTERVALO_BAIXAS_RECENTES_MS = 2 * 60 * 1000;
const DIAS_JANELA_BAIXAS_RECENTES = 2;
const MAX_CONTAS_CONFERIDAS_POR_CICLO = 40;
const ultimaChecagemBaixasPorMes = new Map<string, number>();
const baixasRecentesEmAndamento = new Set<string>();

async function aplicarBaixasRecentes(chave: string, mesReferencia: Date): Promise<void> {
  const { baseUrl, apiKey } = getConfig();
  const base = cacheResumoFinanceiroPorMes.get(chave);
  if (!base || !baseUrl || !apiKey) return;

  const hoje = new Date();
  const hoje0h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const inicioMes = new Date(mesReferencia.getFullYear(), mesReferencia.getMonth(), 1);
  const inicioJanela = new Date(hoje0h);
  inicioJanela.setDate(inicioJanela.getDate() - (DIAS_JANELA_BAIXAS_RECENTES - 1));
  const desde = inicioJanela > inicioMes ? inicioJanela : inicioMes;

  const recebimentos = await coletarTudo<RecebimentoRaw>('recebimentos', baseUrl, apiKey, comFiltroEmpresa(intervaloQuery('dataRecebimento', desde, hoje)));
  const pagamentos = await coletarTudo<PagamentoRaw>('pagamentos', baseUrl, apiKey, comFiltroEmpresa(intervaloQuery('dataPagamento', desde, hoje)));

  const jaConcluidas = new Set(base.resumo.contasConcluidas.map((c) => `${c.tipo}:${c.id}`));
  let novosRecebimentos = recebimentos.filter((r) => mesmoMes(parseDataBrApi(r.dataRecebimento), inicioMes) && !jaConcluidas.has(`receber:${r.id}`));
  let novosPagamentos = pagamentos.filter((p) => mesmoMes(parseDataBrApi(p.dataPagamento), inicioMes) && !jaConcluidas.has(`pagar:${p.id}`));
  if (novosRecebimentos.length === 0 && novosPagamentos.length === 0) return;

  // Só confere no Nomus as contas que ainda estão abertas no cache. O que passar
  // do limite por ciclo fica de fora agora (e é tratado no ciclo seguinte).
  const abertasPagar = new Set(base.resumo.contasPagar.map((c) => c.id));
  const abertasReceber = new Set(base.resumo.contasReceber.map((c) => c.id));
  const idsPagar = [...new Set(novosPagamentos.map((p) => p.idContaPagar).filter((id): id is number => id != null && abertasPagar.has(String(id))))];
  const idsReceber = [...new Set(novosRecebimentos.map((r) => r.idContaReceber).filter((id): id is number => id != null && abertasReceber.has(String(id))))];
  const conferirPagar = idsPagar.slice(0, MAX_CONTAS_CONFERIDAS_POR_CICLO);
  const conferirReceber = idsReceber.slice(0, Math.max(0, MAX_CONTAS_CONFERIDAS_POR_CICLO - conferirPagar.length));
  const adiadasPagar = new Set(idsPagar.slice(conferirPagar.length));
  const adiadasReceber = new Set(idsReceber.slice(conferirReceber.length));
  novosPagamentos = novosPagamentos.filter((p) => p.idContaPagar == null || !adiadasPagar.has(p.idContaPagar));
  novosRecebimentos = novosRecebimentos.filter((r) => r.idContaReceber == null || !adiadasReceber.has(r.idContaReceber));

  const situacao = async (endpoint: 'contasPagar' | 'contasReceber', ids: number[]) => {
    const quitadas = new Set<string>();
    const saldos = new Map<string, number>();
    const falhas = new Set<number>();
    for (const id of ids) {
      try {
        const conta = (await fetchComRetry(`${baseUrl}/${endpoint}/${id}`, apiKey)) as ContaFinanceiraRaw;
        if (conta.status === true) quitadas.add(String(id));
        else saldos.set(String(id), Math.abs(parseNum(conta.saldoReceber)));
      } catch (err) {
        console.error(`[nomus] não consegui conferir ${endpoint}/${id}:`, err);
        falhas.add(id);
      }
    }
    return { quitadas, saldos, falhas };
  };
  const pagar = await situacao('contasPagar', conferirPagar);
  const receber = await situacao('contasReceber', conferirReceber);

  // Falhou ao conferir a conta: não registra a baixa agora, pra tentar de novo no próximo ciclo.
  novosPagamentos = novosPagamentos.filter((p) => p.idContaPagar == null || !pagar.falhas.has(p.idContaPagar));
  novosRecebimentos = novosRecebimentos.filter((r) => r.idContaReceber == null || !receber.falhas.has(r.idContaReceber));
  if (novosRecebimentos.length === 0 && novosPagamentos.length === 0) return;

  const contasPagar = base.resumo.contasPagar
    .filter((c) => !pagar.quitadas.has(c.id))
    .map((c) => (pagar.saldos.has(c.id) ? { ...c, valor: pagar.saldos.get(c.id)! } : c));
  const contasReceber = base.resumo.contasReceber
    .filter((c) => !receber.quitadas.has(c.id))
    .map((c) => (receber.saldos.has(c.id) ? { ...c, valor: receber.saldos.get(c.id)! } : c));

  const fluxoCaixa = base.resumo.fluxoCaixa.map((mes) => ({ ...mes }));
  const mesCorrente = fluxoCaixa[fluxoCaixa.length - 1];
  mesCorrente.receitas += novosRecebimentos.reduce((soma, r) => soma + parseNum(r.valorRecebido), 0);
  mesCorrente.despesas += novosPagamentos.reduce((soma, p) => soma + parseNum(p.valorPago), 0);

  const resumo: ResumoFinanceiro = {
    ...base.resumo,
    ...calcularTotaisAbertos(contasReceber, contasPagar),
    contasReceber,
    contasPagar,
    contasConcluidas: [
      ...base.resumo.contasConcluidas,
      ...novosRecebimentos.map(recebimentoParaConcluida),
      ...novosPagamentos.map(pagamentoParaConcluida),
    ],
    fluxoCaixa,
    saldoMes: mesCorrente.receitas - mesCorrente.despesas,
    atualizadoEm: new Date().toISOString(),
  };

  // Se uma varredura completa terminou enquanto isso, o cache dela é mais novo
  // que a base usada aqui — descarta este ajuste em vez de sobrescrevê-la.
  if (cacheResumoFinanceiroPorMes.get(chave)?.atualizadoEm !== base.atualizadoEm) return;
  cacheResumoFinanceiroPorMes.set(chave, { atualizadoEm: base.atualizadoEm, resumo });
  persistirCacheResumosNoDisco(cacheResumoFinanceiroPorMes);
  console.log(`[nomus] baixas recentes aplicadas em ${chave}: ${novosPagamentos.length} pagamento(s), ${novosRecebimentos.length} recebimento(s)`);
}

function agendarBaixasRecentes(chave: string, mesReferencia: Date): void {
  if (baixasRecentesEmAndamento.has(chave)) return;
  const agora = Date.now();
  if (agora - (ultimaChecagemBaixasPorMes.get(chave) ?? 0) < INTERVALO_BAIXAS_RECENTES_MS) return;
  ultimaChecagemBaixasPorMes.set(chave, agora);
  baixasRecentesEmAndamento.add(chave);
  aplicarBaixasRecentes(chave, mesReferencia)
    .catch((err) => console.error(`[nomus] falha ao aplicar baixas recentes de ${chave}:`, err))
    .finally(() => baixasRecentesEmAndamento.delete(chave));
}

// mes: "AAAA-MM" — omitido cai no mês corrente.
//
// Stale-while-revalidate: uma vez que um mês foi buscado ao menos uma vez,
// o cache dele nunca mais é descartado — CACHE_TTL_FINANCEIRO_MS só decide
// quando ele vira "velho" e dispara uma atualização em SEGUNDO PLANO (sem
// bloquear quem pediu). Assim a tela sempre tem algum dado pra mostrar; só a
// toda primeira consulta de um mês nunca visto antes precisa esperar de
// verdade a varredura completa no Nomus.
async function getResumoFinanceiroCacheado(mes?: string): Promise<ResumoFinanceiro> {
  const hoje = new Date();
  let mesReferencia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  if (mes) {
    mesReferencia = parseMesReferencia(mes) ?? mesReferencia;
  }
  const chave = chaveMes(mesReferencia);

  const cacheado = cacheResumoFinanceiroPorMes.get(chave);
  if (cacheado) {
    const desatualizado = Date.now() - cacheado.atualizadoEm >= CACHE_TTL_FINANCEIRO_MS;
    if (desatualizado && !cacheResumoFinanceiroEmAndamentoPorMes.has(chave)) {
      const atualizacao = montarResumoFinanceiro(mesReferencia)
        .then((resumo) => {
          const novo = { atualizadoEm: Date.now(), resumo };
          cacheResumoFinanceiroPorMes.set(chave, novo);
          persistirCacheResumosNoDisco(cacheResumoFinanceiroPorMes);
          return novo;
        })
        .catch((err) => {
          // Falhou a atualização em segundo plano — mantém o dado velho no
          // cache (é melhor que sumir da tela) e tenta de novo na próxima vez.
          console.error(`Erro ao atualizar resumo financeiro de ${chave} em segundo plano:`, err);
          return cacheado;
        })
        .finally(() => {
          cacheResumoFinanceiroEmAndamentoPorMes.delete(chave);
        });
      cacheResumoFinanceiroEmAndamentoPorMes.set(chave, atualizacao);
    }
    // Só o mês corrente recebe baixas novas; meses passados já estão fechados.
    if (mesmoMes(mesReferencia, hoje)) agendarBaixasRecentes(chave, mesReferencia);
    return cacheado.resumo;
  }

  // Nada em cache ainda pra esse mês — não tem o que devolver de imediato.
  let emAndamento = cacheResumoFinanceiroEmAndamentoPorMes.get(chave);
  if (!emAndamento) {
    emAndamento = montarResumoFinanceiro(mesReferencia)
      .then((resumo) => {
        const novo = { atualizadoEm: Date.now(), resumo };
        cacheResumoFinanceiroPorMes.set(chave, novo);
        persistirCacheResumosNoDisco(cacheResumoFinanceiroPorMes);
        return novo;
      })
      .finally(() => {
        cacheResumoFinanceiroEmAndamentoPorMes.delete(chave);
      });
    cacheResumoFinanceiroEmAndamentoPorMes.set(chave, emAndamento);
  }

  const resultado = cacheResumoFinanceiroPorMes.get(chave) ?? (await emAndamento);
  return resultado.resumo;
}

/**
 * Relê agora o financeiro do mês atual (contas e DRE), ignorando a validade do cache ("Atualizar tudo"). Se uma leitura já
 * estiver em andamento, espera por ela. Falha lança erro e o que estava guardado continua valendo.
 */
export async function atualizarFinanceiroDoMes(): Promise<void> {
  const hoje = new Date();
  const referencia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const chave = chaveMes(referencia);

  let resumo = cacheResumoFinanceiroEmAndamentoPorMes.get(chave);
  if (!resumo) {
    resumo = montarResumoFinanceiro(referencia)
      .then((lido) => {
        const novo = { atualizadoEm: Date.now(), resumo: lido };
        cacheResumoFinanceiroPorMes.set(chave, novo);
        persistirCacheResumosNoDisco(cacheResumoFinanceiroPorMes);
        return novo;
      })
      .finally(() => { cacheResumoFinanceiroEmAndamentoPorMes.delete(chave); });
    cacheResumoFinanceiroEmAndamentoPorMes.set(chave, resumo);
  }
  await resumo;

  let dre = cacheDreEmAndamentoPorMes.get(chave);
  if (!dre) {
    dre = montarDreFinanceira(referencia)
      .then((lida) => {
        const novo = { atualizadoEm: Date.now(), dre: lida };
        cacheDrePorMes.set(chave, novo);
        persistirCacheDreNoDisco(cacheDrePorMes);
        return novo;
      })
      .finally(() => cacheDreEmAndamentoPorMes.delete(chave));
    cacheDreEmAndamentoPorMes.set(chave, dre);
  }
  await dre;
}

// Camada de replanejamento local é aplicada FORA do cache do Nomus, sempre na
// hora — assim mover uma conta pro calendário reflete no próximo GET, sem
// precisar esperar o cache do Nomus expirar (10 min) ou forçar uma nova
// varredura cara só por causa de um replanejamento (que é 100% local).
export async function getResumoFinanceiro(mes?: string): Promise<ResumoFinanceiro> {
  const resumo = await getResumoFinanceiroCacheado(mes);
  const [contasReceber, contasPagar] = await Promise.all([
    aplicarReprogramacoes(resumo.contasReceber, 'receber'),
    aplicarReprogramacoes(resumo.contasPagar, 'pagar'),
  ]);
  return { ...resumo, contasReceber, contasPagar };
}

const cacheDrePorMes = carregarCacheDreDoDisco();
const cacheDreEmAndamentoPorMes = new Map<string, Promise<CacheDreFinanceira>>();

async function montarDreFinanceira(referencia: Date): Promise<DreFinanceira> {
  const chave = chaveMes(referencia);
  const { baseUrl, apiKey } = getConfig();
  if (!baseUrl || !apiKey) throw new Error('NOMUS_BASE_URL / NOMUS_API_KEY não configurados no .env');

  const inicio = new Date(referencia.getFullYear(), referencia.getMonth(), 1);
  const fim = new Date(referencia.getFullYear(), referencia.getMonth() + 1, 0);
  const porCompetencia = comFiltroEmpresa(intervaloQuery('dataCompetencia', inicio, fim));

  // Duas varreduras por competência são suficientes: valorReceber é o total
  // programado e valorRecebido é quanto dessa mesma competência já foi
  // efetivamente liquidado. Além de conceitualmente mais próximo de uma DRE,
  // isso evita outras duas varreduras pesadas em recebimentos/pagamentos.
  const contasReceber = await coletarTudo<ContaFinanceiraRaw>('contasReceber', baseUrl, apiKey, porCompetencia);
  const contasPagar = await coletarTudo<ContaFinanceiraRaw>('contasPagar', baseUrl, apiKey, porCompetencia);

  const valores = new Map<string, { programado: number; realizado: number }>();
  const contas = new Map<string, DreConta>();
  const somar = (codigo: string | undefined, nome: string | undefined, campo: 'programado' | 'realizado', valor: number) => {
    const codigoGrupo = codigo?.split('.')[0];
    if (!codigo || !codigoGrupo || !GRUPOS_CLASSIFICACAO_FINANCEIRA[codigoGrupo]) return;
    const valorAbsoluto = Math.abs(valor);
    const atual = valores.get(codigoGrupo) || { programado: 0, realizado: 0 };
    atual[campo] += valorAbsoluto;
    valores.set(codigoGrupo, atual);

    const conta = contas.get(codigo) || {
      codigo,
      nome: nome || CLASSIFICACOES_FINANCEIRAS[codigo] || 'Sem classificação',
      programado: 0,
      realizado: 0,
    };
    conta[campo] += valorAbsoluto;
    contas.set(codigo, conta);
  };

  for (const conta of [...contasReceber, ...contasPagar]) {
    somar(conta.classificacao, conta.nomeClassificacao, 'programado', parseNum(conta.valorReceber));
    somar(conta.classificacao, conta.nomeClassificacao, 'realizado', parseNum(conta.valorRecebido));
  }

  const linhas: DreLinha[] = Object.entries(GRUPOS_CLASSIFICACAO_FINANCEIRA)
    .map(([codigoGrupo, grupo]) => ({
      codigoGrupo,
      grupo,
      ...(valores.get(codigoGrupo) || { programado: 0, realizado: 0 }),
      contas: [...contas.values()]
        .filter((conta) => conta.codigo.split('.')[0] === codigoGrupo)
        .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true })),
    }))
    .filter((linha) => linha.programado !== 0 || linha.realizado !== 0);
  return { versao: 2, mesReferencia: chave, linhas, atualizadoEm: new Date().toISOString() };
}

export async function getDreFinanceira(mes?: string): Promise<DreFinanceira> {
  const hoje = new Date();
  const referencia = (mes && parseMesReferencia(mes)) || new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const chave = chaveMes(referencia);
  const cacheado = cacheDrePorMes.get(chave);

  // Stale-while-revalidate: responde imediatamente com o último dado bom,
  // mesmo após reiniciar o servidor, e atualiza o Nomus sem bloquear a tela.
  if (cacheado) {
    const possuiDetalhamento = cacheado.dre.versao === 2 && cacheado.dre.linhas.every((linha) => Array.isArray(linha.contas));
    const desatualizado = !possuiDetalhamento || Date.now() - cacheado.atualizadoEm >= CACHE_TTL_FINANCEIRO_MS;
    if (desatualizado && !cacheDreEmAndamentoPorMes.has(chave)) {
      const atualizacao = montarDreFinanceira(referencia)
        .then((dre) => {
          const novo = { atualizadoEm: Date.now(), dre };
          cacheDrePorMes.set(chave, novo);
          persistirCacheDreNoDisco(cacheDrePorMes);
          return novo;
        })
        .catch((err) => {
          console.error(`Erro ao atualizar DRE de ${chave} em segundo plano:`, err);
          return cacheado;
        })
        .finally(() => cacheDreEmAndamentoPorMes.delete(chave));
      cacheDreEmAndamentoPorMes.set(chave, atualizacao);
    }
    return cacheado.dre;
  }

  // Só a primeira consulta de um mês ainda nunca armazenado precisa aguardar.
  let emAndamento = cacheDreEmAndamentoPorMes.get(chave);
  if (!emAndamento) {
    emAndamento = montarDreFinanceira(referencia)
      .then((dre) => {
        const novo = { atualizadoEm: Date.now(), dre };
        cacheDrePorMes.set(chave, novo);
        persistirCacheDreNoDisco(cacheDrePorMes);
        return novo;
      })
      .finally(() => cacheDreEmAndamentoPorMes.delete(chave));
    cacheDreEmAndamentoPorMes.set(chave, emAndamento);
  }
  return (await emAndamento).dre;
}

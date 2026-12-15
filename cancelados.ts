// Dashboard > Financeiro > Cancelados (servidor): os pedidos cancelados do período, lidos no Nomus e no PCP, e as datas de
// cancelamento. Como nas Comissões, a tela não espera o Nomus: o servidor guarda um retrato (data/cancelados-retrato.json)
// e o atualiza em segundo plano. As datas ficam em data/cancelados.json.
//
// Data de cancelamento: a digitada na tela; senão a do registro do PCP; senão o dia em que a intranet viu o pedido
// cancelado pela primeira vez (só para os que foram cancelados depois que esta tela entrou no ar).

import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { lerPedidosCancelados, type PedidoCanceladoNomus } from './nomus';
import { obterCancelamentosPcp } from './prazoGferro';
import { mesesDoPeriodo, semValor, type PedidoCancelado } from './src/cancelados';

export class ErroCancelados extends Error {
  constructor(mensagem: string, public readonly status = 400) {
    super(mensagem);
  }
}

export interface RespostaCancelados {
  meses: string[];
  atualizadoEm: string | null;
  /** Primeira leitura: ainda não há retrato guardado. */
  carregando?: boolean;
  atualizando?: boolean;
  avisos: string[];
  pedidos: PedidoCancelado[];
  /** Pedidos que o financeiro tirou da tela: não entram na lista, nos totais, no CSV nem na impressão. */
  removidos: Array<{ numero: number; codigo: string; por: string; em: string }>;
  /** Cancelados sem dinheiro nenhum (nada pago, nada cadastrado): ocultos da lista e dos totais. */
  semValor: string[];
}

interface Retrato { atualizadoEm: number; pedidos: PedidoCanceladoNomus[]; datasPcp: Record<string, string>; semPcp: boolean }
interface Datas {
  informadas: Record<string, { data: string; por: string; em: string }>;
  /** Dia em que a intranet viu cada cancelamento; null = já estava cancelado na primeira leitura. */
  vistos: Record<string, string | null>;
  /** Pedidos tirados da tela (cancelamento que não conta). Ausente nos arquivos antigos. */
  removidos?: Record<string, { por: string; em: string }>;
  /** Valor cadastrado nos recebíveis, digitado na tela (o Nomus não traz o que o financeiro cadastrou de fato). */
  cadastrados?: Record<string, { valor: number; por: string; em: string }>;
}

export interface FontesCancelados {
  nomus: (meses: string[], numerosDoPcp: number[]) => Promise<PedidoCanceladoNomus[]>;
  pcp: () => Promise<Map<number, string | null> | null>;
  hoje: () => string;
  pasta: () => string;
}

const hojeEmSaoPaulo = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const FONTES: FontesCancelados = { nomus: lerPedidosCancelados, pcp: obterCancelamentosPcp, hoje: hojeEmSaoPaulo, pasta: () => path.join(process.cwd(), 'data') };
const VALIDADE_MS = 15 * 60_000;
const CICLO_MS = 3 * 60 * 60_000;

export function criarCancelados(fontes: FontesCancelados = FONTES) {
  const arquivoRetrato = () => path.join(fontes.pasta(), 'cancelados-retrato.json');
  const arquivoDatas = () => path.join(fontes.pasta(), 'cancelados.json');
  let retrato: Retrato | null | undefined;
  let datas: Datas | undefined;
  let leitura: Promise<void> | null = null;
  let fila: Promise<unknown> = Promise.resolve();

  const lerJson = async (arquivo: string): Promise<any> => {
    try {
      return JSON.parse(await readFile(arquivo, 'utf-8'));
    } catch (erro: any) {
      if (erro?.code === 'ENOENT') return null;
      // Arquivo estragado não pode virar "vazio": a próxima gravação apagaria as datas digitadas.
      throw new ErroCancelados(`Não foi possível ler ${path.basename(arquivo)}.`, 500);
    }
  };
  /** Uma gravação por vez; arquivo temporário + troca, para um corte no meio não estragar o arquivo. */
  const gravarJson = (arquivo: string, conteudo: () => unknown): Promise<void> => {
    const proxima = fila.then(async () => {
      await mkdir(path.dirname(arquivo), { recursive: true });
      await writeFile(`${arquivo}.tmp`, JSON.stringify(conteudo()), 'utf-8');
      await rename(`${arquivo}.tmp`, arquivo);
    });
    fila = proxima.catch(() => undefined);
    return proxima;
  };
  const carregarRetrato = async () => (retrato === undefined ? (retrato = await lerJson(arquivoRetrato()).catch(() => null)) : retrato);
  const carregarDatas = async (): Promise<Datas> => (datas ??= (await lerJson(arquivoDatas())) ?? { informadas: {}, vistos: {} });

  async function reler(): Promise<void> {
    const anterior = await carregarRetrato();
    const doPcp = await fontes.pcp().catch((erro) => { console.error('[cancelados] PCP:', erro?.message ?? erro); return null; });
    // Sem resposta do PCP valem os cancelamentos que ele já tinha mostrado.
    const datasPcp = doPcp ? Object.fromEntries([...doPcp].map(([n, d]) => [n, d ?? ''])) : anterior?.datasPcp ?? {};
    const pedidos = await fontes.nomus(mesesDoPeriodo(fontes.hoje()), Object.keys(datasPcp).map(Number));
    const guardadas = await carregarDatas();
    const primeira = !anterior;
    for (const p of pedidos) if (!(p.numero in guardadas.vistos)) guardadas.vistos[p.numero] = primeira ? null : fontes.hoje();
    retrato = { atualizadoEm: Date.now(), pedidos, datasPcp, semPcp: !doPcp };
    await gravarJson(arquivoDatas(), () => datas);
    await gravarJson(arquivoRetrato(), () => retrato);
  }

  /** Lê agora (uma leitura por vez). Se falhar, o retrato anterior continua valendo. */
  function atualizar(): Promise<void> {
    leitura ??= reler().finally(() => { leitura = null; });
    return leitura;
  }
  const emSegundoPlano = () => { atualizar().catch((erro) => console.error('[cancelados] não atualizou:', erro?.message ?? erro)); };

  async function montar(): Promise<RespostaCancelados> {
    const atual = await carregarRetrato();
    const meses = mesesDoPeriodo(fontes.hoje());
    if (!atual || Date.now() - atual.atualizadoEm > VALIDADE_MS) emSegundoPlano();
    if (!atual) return { meses, atualizadoEm: null, carregando: true, atualizando: true, avisos: [], pedidos: [], removidos: [], semValor: [] };
    const guardadas = await carregarDatas();
    const tirados = guardadas.removidos ?? {};
    const doPeriodo = atual.pedidos.filter((p) => meses.includes(p.dataEmissao.slice(0, 7)));
    const cadastrados = guardadas.cadastrados ?? {};
    const todos = doPeriodo
      .filter((p) => !(p.numero in tirados))
      .map((p): PedidoCancelado => {
        const informada = guardadas.informadas[p.numero]?.data;
        const pcp = atual.datasPcp[p.numero];
        const vista = guardadas.vistos[p.numero];
        const [dataCancelamento, origemData] = informada ? [informada, 'informada' as const] : pcp ? [pcp, 'pcp' as const] : vista ? [vista, 'intranet' as const] : [null, null];
        const digitado = cadastrados[p.numero]?.valor;
        return { ...p, valorCadastrado: digitado ?? p.valorCadastrado, cadastradoInformado: digitado !== undefined, dataCancelamento, origemData };
      });
    const pedidos = todos.filter((p) => !semValor(p));
    return {
      meses,
      atualizadoEm: new Date(atual.atualizadoEm).toISOString(),
      ...(leitura ? { atualizando: true } : {}),
      avisos: atual.semPcp ? ['O PCP não respondeu na última leitura: cancelamentos marcados só lá podem estar faltando.'] : [],
      pedidos,
      semValor: todos.filter(semValor).map((p) => p.codigo),
      removidos: doPeriodo.filter((p) => p.numero in tirados).map((p) => ({ numero: p.numero, codigo: p.codigo, ...tirados[p.numero] })),
    };
  }

  /** Data de cancelamento digitada na tela; null volta para a automática. */
  async function informarData(numero: unknown, data: unknown, usuario: string): Promise<void> {
    if (!Number.isInteger(numero) || (numero as number) <= 0) throw new ErroCancelados('Pedido inválido.');
    if (data !== null && (typeof data !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data)) || data > fontes.hoje())) throw new ErroCancelados('Informe uma data válida, até hoje.');
    const guardadas = await carregarDatas();
    if (data === null) delete guardadas.informadas[numero as number];
    else guardadas.informadas[numero as number] = { data: data as string, por: usuario, em: new Date().toISOString() };
    await gravarJson(arquivoDatas(), () => datas);
  }

  /** Valor cadastrado nos recebíveis, digitado na tela; null volta para a soma das parcelas. */
  async function informarCadastrado(numero: unknown, valor: unknown, usuario: string): Promise<void> {
    if (!Number.isInteger(numero) || (numero as number) <= 0) throw new ErroCancelados('Pedido inválido.');
    if (valor !== null && (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 10_000_000)) throw new ErroCancelados('Informe um valor válido, de zero para cima.');
    const guardadas = await carregarDatas();
    guardadas.cadastrados ??= {};
    if (valor === null) delete guardadas.cadastrados[numero as number];
    else guardadas.cadastrados[numero as number] = { valor: Math.round((valor as number) * 100) / 100, por: usuario, em: new Date().toISOString() };
    await gravarJson(arquivoDatas(), () => datas);
  }

  /** Tira o pedido da tela (cancelamento que não conta) ou o devolve. */
  async function removerDaTela(numero: unknown, remover: unknown, usuario: string): Promise<void> {
    if (!Number.isInteger(numero) || (numero as number) <= 0) throw new ErroCancelados('Pedido inválido.');
    if (typeof remover !== 'boolean') throw new ErroCancelados('Informe se é para remover ou devolver o pedido.');
    const guardadas = await carregarDatas();
    guardadas.removidos ??= {};
    if (remover) guardadas.removidos[numero as number] = { por: usuario, em: new Date().toISOString() };
    else delete guardadas.removidos[numero as number];
    await gravarJson(arquivoDatas(), () => datas);
  }

  /** Abre o que está guardado e relê de tempos em tempos, para a data "vista pela intranet" sair certa. */
  function iniciar(): void {
    const ciclo = () => { emSegundoPlano(); setTimeout(ciclo, CICLO_MS).unref(); };
    setTimeout(ciclo, 45_000).unref();
  }

  return { montar, atualizar, informarData, informarCadastrado, removerDaTela, iniciar };
}

export const cancelados = criarCancelados();

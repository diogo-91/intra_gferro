// Dashboard > Financeiro > Fluxo de Caixa (servidor): o dinheiro que entrou dos pedidos, dia a dia, lido nos recebimentos
// do Nomus, separado entre o recebido na entrega (tela Entregas) e o resto. Matéria prima = CMV pago (e, na aba
// Programado, o que falta pagar). A tela não espera o Nomus: recebe "carregando" na primeira leitura e depois o retrato, relido por baixo.
// Os retratos (vendas e programação) ficam na memória e em data/fluxo-de-caixa-cache.json, para valerem depois de um deploy.
// O saldo do começo de cada dia é digitado na tela e fica em data/fluxo-de-caixa.json.
// A aba "Programado" usa o "a receber" de cada dia da Programação de produção (serviço PCP).

import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { montarRespostaEntregas } from './entregasPainel';
import { lerEntradasDePedidos, lerMateriaPrimaAPagar, lerPagamentosDeMateriaPrima } from './nomus';
import { aplicarReprogramacoes } from './reprogramacoes';
import { lerProgramacaoDoMes } from './programacaoProducao';
import type { ProgramacaoDoMes } from './src/programacaoProducao';
import { numeroDoPedido } from './src/entregas';
import { recebiveisDaProgramacao, separarRecebidoNaEntrega, somarEntradasPorDia, somarPorDia, type ContaDeMateriaPrima, type PagaSemBaixa, type RespostaMateriaPrima, type EntradaDePedido, type RecebidoNaEntrega, type RespostaRecebiveisDoFluxo, type RespostaSaldoDoFluxo, type RespostaVendasDoFluxo } from './src/fluxoDeCaixa';

export class ErroFluxoDeCaixa extends Error {
  constructor(mensagem: string, public readonly status = 400) {
    super(mensagem);
  }
}

export interface FontesFluxoDeCaixa {
  nomus: (inicio: string, fim: string) => Promise<EntradaDePedido[]>;
  hoje: () => string;
  pasta: () => string;
  programacao: (mes: string) => Promise<ProgramacaoDoMes>;
  /** null enquanto a tela Entregas ainda não tem dados. */
  entregas: (inicio: string, fim: string) => Promise<RecebidoNaEntrega[] | null>;
  pagamentos: (inicio: string, fim: string) => Promise<Saida[]>;
  aPagar: (hoje: string) => Promise<ContaAPagar[]>;
}

interface Saldos {
  saldos: Record<string, { valor: number; por: string; em: string }>;
  /** Contas de matéria prima pagas sem baixa no Nomus, por número da conta. */
  semBaixa?: Record<string, PagaSemBaixa & { por: string; em: string }>;
}

/** `conta`: número da conta a pagar no Nomus. */
type Saida = { dia: string; valor: number; conta?: string };
type ContaAPagar = { id: string; fornecedor: string; vencimento: string; valor: number };

/** O que foi lido por último, com a hora da leitura. */
interface Cache {
  vendas: Record<string, { atualizadoEm: number; entradas: EntradaDePedido[] }>;
  recebiveis?: { atualizadoEm: number; dados: RespostaRecebiveisDoFluxo };
  pagamentos?: Record<string, { atualizadoEm: number; saidas: Saida[] }>;
  aPagar?: { atualizadoEm: number; contas: ContaAPagar[] };
}

/** O "recebido na entrega" de cada pedido, do que a tela Entregas tem guardado. */
async function lerRecebidoNaEntrega(inicio: string, fim: string): Promise<RecebidoNaEntrega[] | null> {
  const resposta = await montarRespostaEntregas(inicio, fim);
  if (resposta.carregando) return null;
  return resposta.entregas.flatMap((e) => {
    const numero = numeroDoPedido(e.pedido);
    const valor = e.recebimento?.naEntrega ?? 0;
    return numero && valor > 0 ? [{ dia: e.data, numero, valor }] : [];
  });
}

const FONTES: FontesFluxoDeCaixa = { nomus: lerEntradasDePedidos, hoje: () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), pasta: () => path.join(process.cwd(), 'data'), programacao: lerProgramacaoDoMes, entregas: lerRecebidoNaEntrega, pagamentos: lerPagamentosDeMateriaPrima, aPagar: lerMateriaPrimaAPagar };
const dataValida = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && d >= PRIMEIRA_DATA;
const VALIDADE_MS = 10 * 60_000;
// O pagamento pode ser lançado semanas depois da entrega.
const DIAS_DE_ENTREGA_ANTES = 60;
// As contas a pagar são várias páginas no Nomus (cerca de 1 minuto): relidas com menos frequência.
const VALIDADE_DO_A_PAGAR_MS = 30 * 60_000;
// A programação muda quando o PCP edita a tela, e é rápida de ler.
const VALIDADE_DA_PROGRAMACAO_MS = 2 * 60_000;
/** A tela abre com o dia de hoje: só as datas iniciais lidas por último ficam guardadas. */
const INICIOS_GUARDADOS = 5;
const PRIMEIRA_DATA = '2024-01-01';

export function criarFluxoDeCaixa(fontes: FontesFluxoDeCaixa = FONTES) {
  const leituras = new Map<string, Promise<void>>();
  const tentativas = new Map<string, number>();
  const falhas = new Map<string, any>();
  let fila: Promise<unknown> = Promise.resolve();

  /** Uma gravação por vez; arquivo temporário + troca, para um corte no meio não estragar o arquivo. */
  function gravar(destino: string, conteudo: () => unknown): Promise<void> {
    const gravacao = fila.then(async () => {
      await mkdir(path.dirname(destino), { recursive: true });
      await writeFile(`${destino}.tmp`, JSON.stringify(conteudo()), 'utf-8');
      await rename(`${destino}.tmp`, destino);
    });
    fila = gravacao.catch(() => undefined);
    return gravacao;
  }

  const arquivoDoCache = () => path.join(fontes.pasta(), 'fluxo-de-caixa-cache.json');
  let cache: Promise<Cache> | undefined;
  // Cache que não dá para ler é só cache vazio: a leitura seguinte o refaz.
  const carregarCache = () => (cache ??= readFile(arquivoDoCache(), 'utf-8')
    .then((texto) => ({ vendas: {}, ...JSON.parse(texto) }) as Cache)
    .catch(() => ({ vendas: {} }) as Cache));

  /** Uma leitura por assunto de cada vez. Se falhar, o que estava guardado continua valendo. */
  function renovar(chave: string, buscar: (guardado: Cache) => Promise<void>): Promise<void> {
    let leitura = leituras.get(chave);
    if (!leitura) {
      falhas.delete(chave);
      tentativas.set(chave, Date.now());
      leitura = carregarCache()
        .then(async (guardado) => {
          await buscar(guardado);
          await gravar(arquivoDoCache(), () => guardado).catch((erro) => console.error('[fluxo de caixa] não gravou o cache:', erro?.message ?? erro));
        })
        .catch((erro) => { falhas.set(chave, erro); console.error(`[fluxo de caixa] não leu ${chave}:`, erro?.message ?? erro); })
        .finally(() => { leituras.delete(chave); });
      leituras.set(chave, leitura);
    }
    return leitura;
  }

  /** Retrato velho é relido por baixo; depois de uma falha, só se tenta de novo passada a validade. */
  const venceu = (chave: string, atualizadoEm: number, validade: number) => Date.now() - atualizadoEm > validade && Date.now() - (tentativas.get(chave) ?? 0) > validade;

  const chaveDasVendas = (inicio: string) => `os recebimentos desde ${inicio}`;
  function ler(inicio: string): Promise<void> {
    return renovar(chaveDasVendas(inicio), async (guardado) => {
      const entradas = await fontes.nomus(inicio, fontes.hoje());
      delete guardado.vendas[inicio];
      guardado.vendas[inicio] = { atualizadoEm: Date.now(), entradas };
      for (const antigo of Object.keys(guardado.vendas).slice(0, -INICIOS_GUARDADOS)) delete guardado.vendas[antigo];
    });
  }

  async function vendas(inicio: unknown): Promise<RespostaVendasDoFluxo> {
    if (!dataValida(inicio)) throw new ErroFluxoDeCaixa('Informe uma data inicial a partir de 2024.');
    // Período que ainda não começou: não entrou nada, não há o que ler.
    if (inicio > fontes.hoje()) return { porDia: {}, naEntrega: {}, atualizadoEm: new Date().toISOString() };
    const chave = chaveDasVendas(inicio);
    const retrato = (await carregarCache()).vendas[inicio];
    // Cache de uma versão anterior não tem as entradas uma a uma: lê de novo.
    if (!retrato?.entradas) {
      // Avisa a falha uma vez; o pedido seguinte tenta de novo.
      if (falhas.delete(chave)) throw new ErroFluxoDeCaixa('Não foi possível ler os recebimentos no Nomus.', 502);
      void ler(inicio);
      return { porDia: {}, naEntrega: {}, atualizadoEm: null, carregando: true };
    }
    if (venceu(chave, retrato.atualizadoEm, VALIDADE_MS)) void ler(inicio);
    const antes = new Date(`${inicio}T00:00:00Z`);
    antes.setUTCDate(antes.getUTCDate() - DIAS_DE_ENTREGA_ANTES);
    const entregas = await fontes.entregas(antes.toISOString().slice(0, 10), fontes.hoje());
    const partes = separarRecebidoNaEntrega(retrato.entradas, entregas ?? []);
    return {
      porDia: somarEntradasPorDia(partes.vendas),
      naEntrega: somarEntradasPorDia(partes.naEntrega),
      atualizadoEm: new Date(retrato.atualizadoEm).toISOString(),
      atualizando: leituras.has(chave) || entregas === null,
      ...(entregas === null ? { semEntregas: true } : {}),
    };
  }

  /** Guardado na hora; vencido é relido por baixo. Sem nada guardado: "carregando" (ou a falha, uma vez). */
  async function materiaPrima<T extends { atualizadoEm: number }>(chave: string, pegar: (c: Cache) => T | undefined, buscar: (c: Cache) => Promise<void>, montar: (retrato: T) => Promise<Pick<RespostaMateriaPrima, 'porDia' | 'semBaixa' | 'contas'>>, validade = VALIDADE_MS): Promise<RespostaMateriaPrima> {
    const retrato = pegar(await carregarCache());
    if (!retrato) {
      if (falhas.delete(chave)) throw new ErroFluxoDeCaixa('Não foi possível ler a matéria prima no Nomus.', 502);
      void renovar(chave, buscar);
      return { porDia: {}, atualizadoEm: null, carregando: true };
    }
    if (venceu(chave, retrato.atualizadoEm, validade)) void renovar(chave, buscar);
    return { ...(await montar(retrato)), atualizadoEm: new Date(retrato.atualizadoEm).toISOString(), atualizando: leituras.has(chave) };
  }

  /** Matéria prima já paga, de `inicio` até hoje. */
  async function materiaPrimaPaga(inicio: unknown): Promise<RespostaMateriaPrima> {
    if (!dataValida(inicio)) throw new ErroFluxoDeCaixa('Informe uma data inicial a partir de 2024.');
    if (inicio > fontes.hoje()) return { porDia: {}, atualizadoEm: new Date().toISOString() };
    return materiaPrima(`os pagamentos desde ${inicio}`, (c) => c.pagamentos?.[inicio], async (guardado) => {
      const saidas = await fontes.pagamentos(inicio, fontes.hoje());
      const todos = (guardado.pagamentos ??= {});
      delete todos[inicio];
      todos[inicio] = { atualizadoEm: Date.now(), saidas };
      for (const antigo of Object.keys(todos).slice(0, -INICIOS_GUARDADOS)) delete todos[antigo];
    }, async (retrato) => {
      // Marcada na tela vale até o Nomus mostrar o pagamento da mesma conta: aí fica só o do Nomus.
      const baixadas = new Set(retrato.saidas.map((s) => s.conta));
      const semBaixa = Object.values((await carregarSaldos()).semBaixa ?? {})
        .filter((m) => m.pagaEm >= inicio && m.pagaEm <= fontes.hoje() && !baixadas.has(m.id))
        .map(({ por: _por, em: _em, ...m }) => m);
      return { porDia: somarPorDia([...retrato.saidas, ...semBaixa.map((m) => ({ dia: m.pagaEm, valor: m.valor }))]), semBaixa };
    });
  }

  /** Matéria prima a pagar de hoje em diante, com os reagendamentos feitos no Planejamento Financeiro. */
  function materiaPrimaAPagar(): Promise<RespostaMateriaPrima> {
    return materiaPrima('a matéria prima a pagar', // Cache de uma versão anterior não tem o fornecedor: lê de novo.
      (c) => (c.aPagar?.contas.every((conta) => conta.fornecedor) ? c.aPagar : undefined), async (guardado) => {
      guardado.aPagar = { atualizadoEm: Date.now(), contas: await fontes.aPagar(fontes.hoje()) };
    }, async (retrato) => {
      const marcadas = (await carregarSaldos()).semBaixa ?? {};
      const contas: ContaDeMateriaPrima[] = (await aplicarReprogramacoes(retrato.contas, 'pagar'))
        .filter((c) => !marcadas[c.id])
        .map((c) => ({ id: c.id, fornecedor: c.fornecedor, dia: c.vencimento.split('/').reverse().join('-'), valor: c.valor }))
        .sort((a, b) => a.dia.localeCompare(b.dia));
      const hoje = fontes.hoje();
      return { porDia: somarPorDia(contas.filter((c) => c.dia >= hoje)), contas };
    }, VALIDADE_DO_A_PAGAR_MS);
  }

  /** Marca uma conta em aberto como paga em `dia` (ainda sem baixa no Nomus); `dia` null desfaz. */
  async function marcarPaga(id: unknown, dia: unknown, usuario: string): Promise<void> {
    if (typeof id !== 'string' || !id) throw new ErroFluxoDeCaixa('Conta inválida.');
    const atuais = await carregarSaldos();
    const marcadas = (atuais.semBaixa ??= {});
    if (dia === null) delete marcadas[id];
    else {
      if (!dataValida(dia) || dia > fontes.hoje()) throw new ErroFluxoDeCaixa('Informe o dia do pagamento, até hoje.');
      const conta = (await carregarCache()).aPagar?.contas.find((c) => c.id === id);
      if (!conta) throw new ErroFluxoDeCaixa('Essa conta não está mais em aberto.', 404);
      marcadas[id] = { id, fornecedor: conta.fornecedor, dia: conta.vencimento.split('/').reverse().join('-'), valor: conta.valor, pagaEm: dia, por: usuario, em: new Date().toISOString() };
    }
    await gravar(arquivo(), () => atuais);
  }

  const PROGRAMACAO = 'a programação';
  /** A programação vai do mês atual até 3 meses à frente. */
  function lerRecebiveis(): Promise<void> {
    return renovar(PROGRAMACAO, async (guardado) => {
      const [ano, mes] = fontes.hoje().split('-').map(Number);
      const meses = [0, 1, 2, 3].map((n) => new Date(Date.UTC(ano, mes - 1 + n, 1)).toISOString().slice(0, 7));
      const programacoes = await Promise.all(meses.map((m) => fontes.programacao(m)));
      guardado.recebiveis = { atualizadoEm: Date.now(), dados: recebiveisDaProgramacao(programacoes.flatMap((p) => p.semanas.flatMap((s) => s.dias))) };
    });
  }

  /** Responde com o que está guardado; só a primeira vez de todas espera o serviço do PCP. */
  async function recebiveis(): Promise<RespostaRecebiveisDoFluxo> {
    const guardado = await carregarCache();
    if (!guardado.recebiveis) await lerRecebiveis();
    else if (venceu(PROGRAMACAO, guardado.recebiveis.atualizadoEm, VALIDADE_DA_PROGRAMACAO_MS)) void lerRecebiveis();
    const retrato = guardado.recebiveis;
    if (!retrato) {
      const erro = falhas.get(PROGRAMACAO);
      // Só as mensagens do próprio serviço (com status) vão para a tela.
      throw new ErroFluxoDeCaixa(erro?.status ? erro.message : 'Não foi possível ler a programação de produção.', 502);
    }
    return { ...retrato.dados, atualizadoEm: new Date(retrato.atualizadoEm).toISOString(), atualizando: leituras.has(PROGRAMACAO) };
  }

  const arquivo = () => path.join(fontes.pasta(), 'fluxo-de-caixa.json');
  let guardados: Saldos | undefined;
  const carregarSaldos = async (): Promise<Saldos> => {
    if (guardados) return guardados;
    try {
      return (guardados = JSON.parse(await readFile(arquivo(), 'utf-8')) as Saldos);
    } catch (erro: any) {
      // Arquivo estragado não pode virar "vazio": a próxima gravação apagaria os saldos digitados.
      if (erro?.code !== 'ENOENT') throw new ErroFluxoDeCaixa('Não foi possível ler os saldos guardados.', 500);
      return (guardados = { saldos: {} });
    }
  };

  async function saldo(data: unknown): Promise<RespostaSaldoDoFluxo> {
    if (!dataValida(data)) throw new ErroFluxoDeCaixa('Data inválida.');
    const { saldos } = await carregarSaldos();
    const anterior = Object.keys(saldos).filter((d) => d < data).sort().pop();
    return { valor: saldos[data]?.valor ?? null, ultimo: anterior ? { data: anterior, valor: saldos[anterior].valor } : null };
  }

  /** Saldo do começo do dia, digitado na tela; null apaga. */
  async function informarSaldo(data: unknown, valor: unknown, usuario: string): Promise<RespostaSaldoDoFluxo> {
    if (!dataValida(data)) throw new ErroFluxoDeCaixa('Data inválida.');
    if (valor !== null && (typeof valor !== 'number' || !Number.isFinite(valor) || Math.abs(valor) > 1_000_000_000)) throw new ErroFluxoDeCaixa('Informe um valor válido.');
    const atuais = await carregarSaldos();
    if (valor === null) delete atuais.saldos[data];
    else atuais.saldos[data] = { valor: Math.round((valor as number) * 100) / 100, por: usuario, em: new Date().toISOString() };
    await gravar(arquivo(), () => atuais);
    return saldo(data);
  }

  return { vendas, ler, recebiveis, lerRecebiveis, materiaPrimaPaga, materiaPrimaAPagar, marcarPaga, saldo, informarSaldo };
}

export const fluxoDeCaixa = criarFluxoDeCaixa();

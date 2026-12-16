// Dashboard > Financeiro > Fluxo de Caixa (servidor): o dinheiro que entrou dos pedidos, dia a dia, lido nos recebimentos
// do Nomus. A tela não espera o Nomus: recebe "carregando" na primeira leitura e depois o retrato, relido por baixo.
// O saldo do começo de cada dia é digitado na tela e fica em data/fluxo-de-caixa.json.
// A aba "Programado" usa o "a receber" de cada dia da Programação de produção (serviço PCP).

import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { lerEntradasDePedidos } from './nomus';
import { lerProgramacaoDoMes } from './programacaoProducao';
import type { ProgramacaoDoMes } from './src/programacaoProducao';
import { recebiveisDaProgramacao, somarEntradasPorDia, type EntradaDePedido, type RespostaRecebiveisDoFluxo, type RespostaSaldoDoFluxo, type RespostaVendasDoFluxo, type VendasDoDia } from './src/fluxoDeCaixa';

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
}

interface Saldos { saldos: Record<string, { valor: number; por: string; em: string }> }

const FONTES: FontesFluxoDeCaixa = { nomus: lerEntradasDePedidos, hoje: () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), pasta: () => path.join(process.cwd(), 'data'), programacao: lerProgramacaoDoMes };
const dataValida = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && d >= PRIMEIRA_DATA;
const VALIDADE_MS = 10 * 60_000;
const PRIMEIRA_DATA = '2024-01-01';

export function criarFluxoDeCaixa(fontes: FontesFluxoDeCaixa = FONTES) {
  const retratos = new Map<string, { atualizadoEm: number; porDia: Record<string, VendasDoDia> }>();
  const leituras = new Map<string, Promise<void>>();
  const falhas = new Set<string>();

  /** Uma leitura por data inicial de cada vez. Se falhar, o retrato anterior continua valendo. */
  function ler(inicio: string): Promise<void> {
    let leitura = leituras.get(inicio);
    if (!leitura) {
      falhas.delete(inicio);
      leitura = fontes.nomus(inicio, fontes.hoje())
        .then((entradas) => { retratos.set(inicio, { atualizadoEm: Date.now(), porDia: somarEntradasPorDia(entradas) }); })
        .catch((erro) => { falhas.add(inicio); console.error('[fluxo de caixa] não leu os recebimentos:', erro?.message ?? erro); })
        .finally(() => { leituras.delete(inicio); });
      leituras.set(inicio, leitura);
    }
    return leitura;
  }

  async function vendas(inicio: unknown): Promise<RespostaVendasDoFluxo> {
    if (!dataValida(inicio)) throw new ErroFluxoDeCaixa('Informe uma data inicial a partir de 2024.');
    // Período que ainda não começou: não entrou nada, não há o que ler.
    if (inicio > fontes.hoje()) return { porDia: {}, atualizadoEm: new Date().toISOString() };
    const retrato = retratos.get(inicio);
    if (!retrato) {
      // Avisa a falha uma vez; o pedido seguinte tenta de novo.
      if (falhas.delete(inicio)) throw new ErroFluxoDeCaixa('Não foi possível ler os recebimentos no Nomus.', 502);
      void ler(inicio);
      return { porDia: {}, atualizadoEm: null, carregando: true };
    }
    if (Date.now() - retrato.atualizadoEm > VALIDADE_MS) void ler(inicio);
    return { porDia: retrato.porDia, atualizadoEm: new Date(retrato.atualizadoEm).toISOString() };
  }

  /** A programação vai do mês atual até 2 meses à frente; é lida na hora, para valer o que está na tela do PCP. */
  async function recebiveis(): Promise<RespostaRecebiveisDoFluxo> {
    const [ano, mes] = fontes.hoje().split('-').map(Number);
    const meses = [0, 1, 2].map((n) => new Date(Date.UTC(ano, mes - 1 + n, 1)).toISOString().slice(0, 7));
    try {
      const programacoes = await Promise.all(meses.map((m) => fontes.programacao(m)));
      return recebiveisDaProgramacao(programacoes.flatMap((p) => p.semanas.flatMap((s) => s.dias)));
    } catch (erro: any) {
      console.error('[fluxo de caixa] não leu a programação:', erro?.message ?? erro);
      // Só as mensagens do próprio serviço (com status) vão para a tela.
      throw new ErroFluxoDeCaixa(erro?.status ? erro.message : 'Não foi possível ler a programação de produção.', 502);
    }
  }

  const arquivo = () => path.join(fontes.pasta(), 'fluxo-de-caixa.json');
  let guardados: Saldos | undefined;
  let fila: Promise<unknown> = Promise.resolve();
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
    // Uma gravação por vez; arquivo temporário + troca, para um corte no meio não estragar o arquivo.
    const gravacao = fila.then(async () => {
      await mkdir(path.dirname(arquivo()), { recursive: true });
      await writeFile(`${arquivo()}.tmp`, JSON.stringify(atuais), 'utf-8');
      await rename(`${arquivo()}.tmp`, arquivo());
    });
    fila = gravacao.catch(() => undefined);
    await gravacao;
    return saldo(data);
  }

  return { vendas, ler, recebiveis, saldo, informarSaldo };
}

export const fluxoDeCaixa = criarFluxoDeCaixa();

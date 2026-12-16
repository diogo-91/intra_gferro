// Dashboard > Financeiro > Fluxo de Caixa (servidor): o dinheiro que entrou dos pedidos, dia a dia, lido nos recebimentos
// do Nomus. A tela não espera o Nomus: recebe "carregando" na primeira leitura e depois o retrato, relido por baixo.

import { lerEntradasDePedidos } from './nomus';
import { somarEntradasPorDia, type EntradaDePedido, type RespostaVendasDoFluxo, type VendasDoDia } from './src/fluxoDeCaixa';

export class ErroFluxoDeCaixa extends Error {
  constructor(mensagem: string, public readonly status = 400) {
    super(mensagem);
  }
}

export interface FontesFluxoDeCaixa {
  nomus: (inicio: string, fim: string) => Promise<EntradaDePedido[]>;
  hoje: () => string;
}

const FONTES: FontesFluxoDeCaixa = { nomus: lerEntradasDePedidos, hoje: () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) };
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
    if (typeof inicio !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(inicio) || Number.isNaN(Date.parse(inicio)) || inicio < PRIMEIRA_DATA) throw new ErroFluxoDeCaixa('Informe uma data inicial a partir de 2024.');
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

  return { vendas, ler };
}

export const fluxoDeCaixa = criarFluxoDeCaixa();

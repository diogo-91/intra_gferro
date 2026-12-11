import { buscarPedidosPorCodigo, type PedidoParaPainel } from './nomus';
import { obterItensPcp, type ItensPcp } from './prazoGferro';

// Credix > Carteiras: quais pedidos já foram cancelados. O pedido conta como cancelado quando o Nomus deu todos os itens
// como cancelados/devolvidos, ou quando a equipe marcou tudo como cancelado na Programação do PCP.

const CANCELADO_NO_NOMUS = new Set([6, 8]); // Cancelado, Devolvido totalmente
const VALIDADE_MS = 10 * 60_000;

export const canceladoNoNomus = (itens: PedidoParaPainel['itens']) => itens.length > 0 && itens.every((i) => i.status != null && CANCELADO_NO_NOMUS.has(i.status));
/** Nenhum item aberto e nenhum entregue: o que sobrou foi cancelado ou devolvido. */
export const canceladoNoPcp = (itens: ItensPcp | undefined) => !!itens && itens.total > 0 && itens.abertos === 0 && itens.entregues === 0;

interface Fontes {
  nomus: (codigos: string[]) => Promise<PedidoParaPainel[]>;
  pcp: () => Promise<Map<number, ItensPcp> | null>;
}
const FONTES: Fontes = { nomus: buscarPedidosPorCodigo, pcp: obterItensPcp };

const guardado = new Map<number, { cancelado: boolean; em: number }>();
export const esquecerCancelados = () => guardado.clear(); // para os testes

const codigoDoPedido = (n: number) => `PD ${String(n).padStart(5, '0')}`;

/** Dos números pedidos, os que estão cancelados. Se uma das fontes falhar, vale a outra (e o resultado dessa vez não fica guardado). */
export async function pedidosCancelados(numeros: number[], fontes: Fontes = FONTES): Promise<number[]> {
  const unicos = [...new Set(numeros.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  const agora = Date.now();
  const faltam = unicos.filter((n) => !guardado.has(n) || agora - guardado.get(n)!.em > VALIDADE_MS);

  if (faltam.length) {
    let completo = true;
    const noNomus = new Set<number>();
    try {
      for (const p of await fontes.nomus(faltam.map(codigoDoPedido))) {
        const n = Number(/\d+/.exec(p.codigoPedido)?.[0]);
        if (n && canceladoNoNomus(p.itens)) noNomus.add(n);
      }
    } catch (e: any) { completo = false; console.error('Credix: não consegui ler os pedidos no Nomus:', e?.message ?? e); }
    let doPcp: Map<number, ItensPcp> | null = null;
    try { doPcp = await fontes.pcp(); } catch (e: any) { console.error('Credix: não consegui ler a Programação do PCP:', e?.message ?? e); }
    if (!doPcp) completo = false;
    for (const n of faltam) {
      const cancelado = noNomus.has(n) || canceladoNoPcp(doPcp?.get(n));
      if (completo) guardado.set(n, { cancelado, em: agora });
      else if (cancelado) guardado.set(n, { cancelado, em: agora - VALIDADE_MS + 60_000 }); // só o que achamos; refaz em 1 minuto
    }
  }
  return unicos.filter((n) => guardado.get(n)?.cancelado);
}

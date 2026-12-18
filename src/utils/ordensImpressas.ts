import type { CardProducao, KanbanProducao } from '../types';

// Programação PCP > Ordens impressas: as ordens de serviço do quadro do Apontamento, separadas pela situação.

/** aguardando = nada começou (é a lista para imprimir). */
export type SituacaoDaOrdem = 'aguardando' | 'processo' | 'finalizada' | 'cancelada';

export interface MarcaDeImpressa { em: string; por: string }

export interface OrdemDeServico {
  idOrdem: number;
  nomeOrdem: string;
  pedido: string;
  numero: number | null;
  /** Só vem para a ordem criada pela intranet; das outras a tela pega o cliente pela programação. */
  cliente: string;
  produto: string;
  quantidade: string;
  unidade: string;
  situacao: SituacaoDaOrdem;
  /** Setor onde a ordem está (só para quem está em processo). */
  setor: string;
  impressa: MarcaDeImpressa | null;
}

// Status do item no pedido de venda: 4/5/10 = atendido ou entregue; 6/8 = cancelado ou devolvido.
const ITEM_CANCELADO = new Set([6, 8]);
const ITEM_ENTREGUE = new Set([4, 5, 10]);

export function situacaoDaOrdem(c: CardProducao & { statusItemPedido?: number | null }): SituacaoDaOrdem {
  const item = Number(c.statusItemPedido);
  if (/cancel/i.test(c.statusOrdem ?? '') || ITEM_CANCELADO.has(item)) return 'cancelada';
  if (c.status === 'CONCLUIDO' || /encerrad/i.test(c.statusOrdem ?? '') || ITEM_ENTREGUE.has(item)) return 'finalizada';
  return c.status !== 'AGUARDANDO' || c.etapasConcluidas > 0 ? 'processo' : 'aguardando';
}

// "PD 01995", "pd1995" e "1995" valem a mesma busca, assim como "OS 02251" e "os 2251".
const paraBusca = (texto: string) => texto.toLowerCase().replace(/\b(pd|os)\s*(?=\d)/g, '$1 ').replace(/\b0+(?=\d)/g, '');

/** Busca da lista de produção: pelo número do pedido, pela ordem de serviço ou pelo cliente. */
export function achouNaBusca(busca: string, numero: number, ordensDoPedido: string[], cliente = ''): boolean {
  const termo = paraBusca(busca.trim());
  return !termo || [`PD ${numero}`, cliente, ...ordensDoPedido].some((campo) => paraBusca(campo).includes(termo));
}

/** O que a intranet guardou de cada ordem que criou (Ordem de Serviço). */
export interface OrdemCriada { nomeOrdem: string; pedido: string; cliente: string; produto: string; quantidade: string; unidade: string }

// O Nomus acrescenta " - 001" ao nome com que a ordem foi criada.
const semSufixo = (nome: string) => nome.replace(/\s*-\s*\d+$/, '').trim().toUpperCase();

/**
 * A ordem criada pela intranet ("OS PD 02727 ITEM 10") chega do Apontamento sem pedido nem produto: completa pelo
 * registro da criação e, na falta dele, pelo número que está no nome.
 */
export function ordensDoQuadro(quadro: KanbanProducao, impressas: Record<string, MarcaDeImpressa>, criadas: OrdemCriada[] = []): OrdemDeServico[] {
  const porNome = new Map(criadas.map((r) => [semSufixo(r.nomeOrdem), r]));
  return [...quadro.colunas.flatMap((c) => c.cards), ...quadro.filaAguardando, ...quadro.concluidos].map((c) => {
    const situacao = situacaoDaOrdem(c);
    const criada = porNome.get(semSufixo(c.nomeOrdem));
    const pedido = c.pedido || criada?.pedido || /^OS (PD \d+) ITEM/i.exec(c.nomeOrdem)?.[1] || '';
    return {
      idOrdem: c.idOrdem,
      nomeOrdem: c.nomeOrdem,
      pedido,
      numero: Number(/\d+/.exec(pedido)?.[0]) || null,
      cliente: criada?.cliente ?? '',
      produto: c.produto || criada?.produto || '',
      quantidade: c.quantidade || criada?.quantidade || '',
      unidade: c.unidadeMedida || criada?.unidade || '',
      situacao,
      setor: situacao === 'processo' ? c.coluna : '',
      impressa: impressas[c.idOrdem] ?? null,
    };
  });
}

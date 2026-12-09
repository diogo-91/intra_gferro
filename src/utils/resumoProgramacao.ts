import type { PedidoDoDia } from '../programacaoProducao';
import type { AndamentoDoPedido, SituacaoNaFabrica } from './andamentoPedidos';

// Dashboard > Programação > Resumo: os totais de um dia (ou da semana) separados pelo andamento na fábrica.

export interface Totais {
  /** Pedidos diferentes (um pedido dividido em partes conta uma vez). */
  pedidos: number;
  m2: number;
  /** Saldo a receber na entrega (soma do que entra com a carga de cada dia). */
  aReceber: number;
}

export interface ResumoDosPedidos {
  programado: Totais;
  /** Chegou na expedição: é o que vale como realizado/finalizado. */
  pronto: Totais;
  produzindo: Totais;
  /** Não começou (inclui pedido sem ordem de produção no Apontamento). */
  parado: Totais;
  /** Em produção: quantos pedidos estão em cada setor (um pedido com ordens em dois setores conta nos dois). */
  porSetor: Record<string, number>;
}

const vazio = (): Totais => ({ pedidos: 0, m2: 0, aReceber: 0 });

/** `andamento` null = o Apontamento ainda não respondeu: ninguém é classificado (tudo fica em `programado`). */
export function resumirPedidos(pedidos: PedidoDoDia[], andamento: Record<number, AndamentoDoPedido> | null): ResumoDosPedidos {
  const r: ResumoDosPedidos = { programado: vazio(), pronto: vazio(), produzindo: vazio(), parado: vazio(), porSetor: {} };
  const vistos = new Set<number>();
  const vistosPor: Record<SituacaoNaFabrica, Set<number>> = { pronto: new Set(), produzindo: new Set(), parado: new Set() };
  for (const p of pedidos) {
    const grupos: Totais[] = [r.programado];
    let situacao: SituacaoNaFabrica | null = null;
    if (andamento) {
      situacao = andamento[p.numero]?.situacao ?? 'parado';
      grupos.push(r[situacao]);
    }
    for (const g of grupos) {
      g.m2 += p.m2;
      g.aReceber += p.aReceberNoDia;
    }
    if (!vistos.has(p.numero)) {
      vistos.add(p.numero);
      r.programado.pedidos += 1;
    }
    if (situacao && !vistosPor[situacao].has(p.numero)) {
      vistosPor[situacao].add(p.numero);
      r[situacao].pedidos += 1;
      if (situacao === 'produzindo') for (const setor of andamento![p.numero].setores) r.porSetor[setor] = (r.porSetor[setor] ?? 0) + 1;
    }
  }
  return r;
}

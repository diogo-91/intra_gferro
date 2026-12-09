import test from 'node:test';
import assert from 'node:assert/strict';
import type { PedidoDoDia } from '../programacaoProducao';
import type { AndamentoDoPedido } from './andamentoPedidos';
import { resumirPedidos } from './resumoProgramacao';

const pedido = (numero: number, m2: number, aReceberNoDia = 0, extra: Partial<PedidoDoDia> = {}): PedidoDoDia =>
  ({ numero, codigo: `PD ${numero}`, cliente: 'x', cidade: 'y', rotaNumero: null, regiao: '', prazo: null, bobinaKg: 0, m2, perfil: '', cor: '', novo: false, temRecebivel: false, aReceber: 0, aReceberNoDia, foraDaCarteira: false, ...extra });

const andamento: Record<number, AndamentoDoPedido> = {
  1: { situacao: 'pronto', setores: [] },
  2: { situacao: 'produzindo', setores: ['COLAGEM'] },
  3: { situacao: 'produzindo', setores: ['CORTE', 'PINTURA'] },
};

test('separa metros, pedidos e valor a receber pelo andamento na fábrica', () => {
  const r = resumirPedidos([pedido(1, 100, 1000), pedido(2, 50, 500), pedido(3, 30, 0), pedido(4, 20, 200)], andamento);
  assert.deepEqual(r.programado, { pedidos: 4, m2: 200, aReceber: 1700 });
  assert.deepEqual(r.pronto, { pedidos: 1, m2: 100, aReceber: 1000 });
  assert.deepEqual(r.produzindo, { pedidos: 2, m2: 80, aReceber: 500 });
  // o 4 não está no Apontamento: não começou
  assert.deepEqual(r.parado, { pedidos: 1, m2: 20, aReceber: 200 });
  assert.deepEqual(r.porSetor, { COLAGEM: 1, CORTE: 1, PINTURA: 1 });
});

test('pedido dividido em partes soma os metros de cada parte mas conta um pedido só', () => {
  const r = resumirPedidos([pedido(1, 60, 0), pedido(1, 40, 900)], andamento);
  assert.deepEqual(r.programado, { pedidos: 1, m2: 100, aReceber: 900 });
  assert.deepEqual(r.pronto, { pedidos: 1, m2: 100, aReceber: 900 });
});

test('sem resposta do Apontamento só o programado é calculado', () => {
  const r = resumirPedidos([pedido(1, 10, 5)], null);
  assert.deepEqual(r.programado, { pedidos: 1, m2: 10, aReceber: 5 });
  assert.deepEqual(r.pronto, { pedidos: 0, m2: 0, aReceber: 0 });
  assert.deepEqual(r.parado, { pedidos: 0, m2: 0, aReceber: 0 });
});

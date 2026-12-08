import test from 'node:test';
import assert from 'node:assert/strict';
import type { CardProducao, KanbanProducao } from '../types';
import { andamentoPorPedido } from './andamentoPedidos';

const ordem = (pedido: string, coluna: string, status: CardProducao['status'] = 'AGUARDANDO', etapasConcluidas = 0): CardProducao =>
  ({ idOrdem: 1, nomeOrdem: 'OS', pedido, coluna, status, etapasConcluidas, totalEtapas: 4, tempoGravadoMs: 0 });

const quadro = (naColuna: CardProducao[], fila: CardProducao[] = [], concluidos: CardProducao[] = []): KanbanProducao =>
  ({ colunas: [{ nome: 'qualquer', cards: naColuna }], filaAguardando: fila, concluidos, atualizadoEm: '' });

test('verde: na expedição, na logística ou concluído', () => {
  const r = andamentoPorPedido(quadro([ordem('PD 00010', 'LOGÍSTICA', 'AGUARDANDO', 3), ordem('PD 00012', 'EXPEDIÇÃO', 'AGUARDANDO', 2)], [], [ordem('PD 00011', 'LOGÍSTICA', 'CONCLUIDO', 4)]));
  assert.equal(r[10].situacao, 'pronto');
  assert.equal(r[11].situacao, 'pronto');
  assert.equal(r[12].situacao, 'pronto');
});

test('amarelo: começou e ainda não chegou na expedição', () => {
  const r = andamentoPorPedido(quadro([ordem('PD 00020', 'COLAGEM', 'AGUARDANDO', 2), ordem('PD 00021', 'CORTE', 'EM_PRODUCAO')]));
  assert.deepEqual(r[20], { situacao: 'produzindo', setores: ['COLAGEM'] });
  assert.deepEqual(r[21], { situacao: 'produzindo', setores: ['CORTE'] });
});

test('vermelho: nenhuma ordem começou', () => {
  const r = andamentoPorPedido(quadro([], [ordem('PD 00030', 'CORTE'), ordem('PD 00030', 'CORTE/FORRO'), ordem('PD 00031', 'EXPEDIÇÃO')]));
  assert.deepEqual(r[30], { situacao: 'parado', setores: [] });
  assert.deepEqual(r[31], { situacao: 'parado', setores: [] });
});

test('várias ordens: uma pronta e outra não deixam o pedido amarelo', () => {
  const r = andamentoPorPedido(quadro([ordem('PD 00040', 'COLAGEM', 'AGUARDANDO', 1)], [ordem('PD 00041', 'CORTE')], [ordem('PD 00040', 'LOGÍSTICA', 'CONCLUIDO', 4), ordem('PD 00041', 'LOGÍSTICA', 'CONCLUIDO', 4)]));
  assert.deepEqual(r[40], { situacao: 'produzindo', setores: ['COLAGEM'] });
  assert.deepEqual(r[41], { situacao: 'produzindo', setores: ['CORTE'] });
});

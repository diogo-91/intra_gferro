import test from 'node:test';
import assert from 'node:assert/strict';
import type { CardProducao, KanbanProducao } from '../types';
import { andamentoPorPedido, comStatusDaFabrica, producaoConcluida, situacaoNaLista } from './andamentoPedidos';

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
  assert.deepEqual(r[20], { situacao: 'produzindo', setores: ['COLAGEM'], porSetor: undefined });
  assert.deepEqual(r[21], { situacao: 'produzindo', setores: ['CORTE'], porSetor: undefined });
});

test('vermelho: nenhuma ordem começou', () => {
  const r = andamentoPorPedido(quadro([], [ordem('PD 00030', 'CORTE'), ordem('PD 00030', 'CORTE/FORRO'), ordem('PD 00031', 'EXPEDIÇÃO')]));
  assert.deepEqual(r[30], { situacao: 'parado', setores: [], porSetor: undefined });
  assert.deepEqual(r[31], { situacao: 'parado', setores: [], porSetor: undefined });
});

test('várias ordens: uma pronta e outra não deixam o pedido amarelo', () => {
  const r = andamentoPorPedido(quadro([ordem('PD 00040', 'COLAGEM', 'AGUARDANDO', 1)], [ordem('PD 00041', 'CORTE')], [ordem('PD 00040', 'LOGÍSTICA', 'CONCLUIDO', 4), ordem('PD 00041', 'LOGÍSTICA', 'CONCLUIDO', 4)]));
  assert.deepEqual(r[40], { situacao: 'produzindo', setores: ['COLAGEM'], porSetor: undefined });
  assert.deepEqual(r[41], { situacao: 'produzindo', setores: ['CORTE'], porSetor: undefined });
});

const comRoteiro = (pedido: string, etapas: [string, 'f' | 'a' | ''][]): CardProducao => {
  const feitas = etapas.filter(([, e]) => e === 'f').length;
  return {
    ...ordem(pedido, etapas.find(([, e]) => e !== 'f')?.[0] ?? 'LOGÍSTICA', feitas === etapas.length ? 'CONCLUIDO' : 'AGUARDANDO', feitas),
    etapas: etapas.map(([coluna, e]) => ({ coluna, feita: e === 'f', aberta: e === 'a' })),
  };
};

test('bolinhas: feito, onde está agora e o que falta', () => {
  const r = andamentoPorPedido(quadro([comRoteiro('PD 00050', [['CORTE', 'f'], ['PINTURA', 'f'], ['COLAGEM', ''], ['EXPEDIÇÃO', ''], ['LOGÍSTICA', '']])]));
  assert.deepEqual(r[50].porSetor, { corte: 'ok', pintura: 'ok', colagem: 'andamento', expedicao: 'nao', logistica: 'nao' });
});

test('bolinhas: pedido que não começou fica todo cinza', () => {
  const r = andamentoPorPedido(quadro([], [comRoteiro('PD 00051', [['CORTE/DOBRA', ''], ['EXPEDIÇÃO', '']])]));
  assert.deepEqual(r[51].porSetor, { corte: 'nao', expedicao: 'nao' });
});

test('bolinhas: setor de várias ordens só fica ok quando todas terminam', () => {
  const r = andamentoPorPedido(quadro(
    [comRoteiro('PD 00052', [['CORTE', 'f'], ['EXPEDIÇÃO', '']])],
    [comRoteiro('PD 00052', [['CORTE/FORRO', ''], ['EXPEDIÇÃO', '']])],
  ));
  assert.deepEqual(r[52].porSetor, { corte: 'ok', expedicao: 'andamento', corteForro: 'nao' });
});

test('a relação da loja recebe as bolinhas pelo número do pedido e avisa quem não tem ordem', () => {
  const linhas = [{ codigo: 'PD 02029' }, { codigo: 'PD 09999' }];
  const [comOrdem, semOrdem] = comStatusDaFabrica(linhas, { 2029: { situacao: 'produzindo', setores: ['COLAGEM'], porSetor: { corte: 'ok', colagem: 'andamento' } } });
  assert.deepEqual(comOrdem.porSetor, { corte: 'ok', colagem: 'andamento' });
  assert.equal(comOrdem.semOrdem, undefined);
  assert.equal(semOrdem.semOrdem, true);
  assert.equal(semOrdem.porSetor, undefined);
});

test('semana ou dia concluído: todos na expedição ou fora da carteira', () => {
  const andamento = { 1: { situacao: 'pronto' as const, setores: [] }, 2: { situacao: 'produzindo' as const, setores: ['COLAGEM'] } };
  const p = (numero: number, foraDaCarteira = false) => ({ numero, foraDaCarteira });
  assert.equal(producaoConcluida([p(1), p(3, true)], andamento), true);
  assert.equal(producaoConcluida([p(1), p(2)], andamento), false);
  assert.equal(producaoConcluida([p(1), p(3)], andamento), false, 'sem ordem no Apontamento não está pronto');
  assert.equal(producaoConcluida([], andamento), false);
  assert.equal(producaoConcluida([p(1)], null), false, 'sem resposta do Apontamento não pinta');
});

test('ordem criada pela intranet conta pelo número no nome; ordem cancelada não conta', () => {
  const intranet = { ...ordem('', 'COLAGEM', 'AGUARDANDO', 2), nomeOrdem: 'OS PD 02727 ITEM 10 - 001' };
  const cancelada = { ...ordem('PD 02727', 'CORTE'), statusOrdem: 'Cancelada' };
  const r = andamentoPorPedido(quadro([intranet, cancelada, { ...ordem('PD 00050', 'CORTE'), statusOrdem: 'Cancelada' }]));
  assert.equal(r[2727].situacao, 'produzindo');
  assert.deepEqual(r[2727].setores, ['COLAGEM']);
  assert.equal(r[50], undefined);
});

test('situação do pedido na lista', () => {
  const andamento = { 1: { situacao: 'produzindo' as const, setores: ['CORTE'] } };
  const de = (n: number) => situacaoNaLista(n, andamento, new Set([2]), new Set([3]));
  assert.deepEqual([de(1), de(2), de(3), de(4)], ['produzindo', 'cancelado', 'pronto', 'semOrdem']);
});

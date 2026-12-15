import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { criarCancelados } from './cancelados';
import { calcularCancelados, mesesDoPeriodo, somarCancelados, type PedidoCancelado } from './src/cancelados';

const pedido = (numero: number, extra: Partial<PedidoCancelado> = {}) => ({ numero, codigo: `PD 0${numero}`, dataEmissao: '2026-11-04', vendedor: 'ANA', valorTotal: 6980, valorRecebido: 3490, valorFrete: 150, ...extra });

test('comissão pela regra da tela Comissões e saldo negativo = diferença das parcelas + comissão', () => {
  const [l] = calcularCancelados([{ ...pedido(2350), dataCancelamento: null, origemData: null }]);
  assert.equal(l.comissao, 83.3); // 2% de 3.490 + 13,50 do frete de 150
  assert.equal(l.saldoNegativo, 3573.3);
  assert.equal(somarCancelados([l, l]).saldoNegativo, 7146.6);
  const [aMais] = calcularCancelados([{ ...pedido(1, { valorTotal: 100, valorRecebido: 120, valorFrete: 0 }), dataCancelamento: null, origemData: null }]);
  assert.equal(aMais.saldoNegativo, 2.4); // recebido acima do pedido não abate a comissão
});

test('o período é o mês atual e os dois anteriores, inclusive na virada do ano', () => {
  assert.deepEqual(mesesDoPeriodo('2026-12-14'), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(mesesDoPeriodo('2027-01-02'), ['2026-11', '2026-12', '2027-01']);
});

test('data de cancelamento: digitada vale mais que a do PCP, que vale mais que o dia em que a intranet viu', async () => {
  const pasta = await mkdtemp(path.join(os.tmpdir(), 'cancelados-'));
  let hoje = '2026-12-14';
  let lista = [pedido(1), pedido(2)];
  let pcpFora = false;
  const c = criarCancelados({ nomus: async () => lista, pcp: async () => (pcpFora ? null : new Map([[1, '2026-11-02']])), hoje: () => hoje, pasta: () => pasta });
  try {
    await c.atualizar();
    const datas = async () => (await c.montar()).pedidos.map((p) => [p.numero, p.dataCancelamento, p.origemData]);
    assert.deepEqual(await datas(), [[1, '2026-11-02', 'pcp'], [2, null, null]]); // já estava cancelado: sem data inventada
    hoje = '2026-12-15';
    lista = [...lista, pedido(3)];
    pcpFora = true;
    await c.atualizar();
    assert.deepEqual(await datas(), [[1, '2026-11-02', 'pcp'], [2, null, null], [3, '2026-12-15', 'intranet']]);
    assert.equal((await c.montar()).avisos.length, 1);
    await c.informarData(2, '2026-12-01', 'Teste');
    assert.deepEqual((await datas())[1], [2, '2026-12-01', 'informada']);
    await c.informarData(2, null, 'Teste');
    assert.deepEqual((await datas())[1], [2, null, null]);
    await assert.rejects(c.informarData(2, '2027-05-01', 'Teste'), /data válida/);
    await assert.rejects(c.informarData('2', '2026-12-01', 'Teste'), /Pedido inválido/);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('o nome do cliente segue junto com o pedido', () => {
  const [l] = calcularCancelados([{ ...pedido(2693, { cliente: 'VITORIA MAYARA DE OLIVEIRA' }), dataCancelamento: null, origemData: null }]);
  assert.equal(l.cliente, 'VITORIA MAYARA DE OLIVEIRA');
});

test('pedido removido da tela sai da lista e dos totais, aparece em "removidos" e pode ser devolvido', async () => {
  const pasta = await mkdtemp(path.join(os.tmpdir(), 'cancelados-'));
  const c = criarCancelados({ nomus: async () => [pedido(1), pedido(2), pedido(3)], pcp: async () => new Map(), hoje: () => '2026-12-14', pasta: () => pasta });
  try {
    await c.atualizar();
    await c.removerDaTela(2, true, 'Teste');
    const r = await c.montar();
    assert.deepEqual(r.pedidos.map((p) => p.numero), [1, 3]);
    assert.deepEqual(r.removidos.map((x) => [x.numero, x.por]), [[2, 'Teste']]);
    await c.atualizar(); // reler o Nomus não traz o pedido de volta
    assert.deepEqual((await c.montar()).pedidos.map((p) => p.numero), [1, 3]);
    await c.removerDaTela(2, false, 'Teste');
    assert.deepEqual((await c.montar()).pedidos.map((p) => p.numero), [1, 2, 3]);
    await assert.rejects(c.removerDaTela('2', true, 'Teste'), /Pedido inválido/);
    await assert.rejects(c.removerDaTela(2, 'sim', 'Teste'), /remover ou devolver/);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('saldo negativo é só a diferença das parcelas + comissão: o que nunca virou parcela não entra', () => {
  const sem = (extra: Partial<PedidoCancelado>) => calcularCancelados([{ ...pedido(9, { valorFrete: 0, ...extra }), dataCancelamento: null, origemData: null }])[0];
  // parcela de 500 com 430 recebidos: 70 + 2% de 430 (comissão)
  const a = sem({ valorTotal: 500, valorRecebido: 430, diferenca: 70 });
  assert.equal(a.comissao, 8.6);
  assert.equal(a.saldoNegativo, 78.6);
  // pedido de 330 mil sem nenhuma parcela lançada: não há diferença
  assert.equal(sem({ valorTotal: 330000, valorRecebido: 0, diferenca: 0 }).saldoNegativo, 0);
  // retrato antigo, sem a diferença: continua valendo valor do pedido − recebido
  assert.equal(sem({ valorTotal: 1000, valorRecebido: 400 }).saldoNegativo, 608);
});

test('o total do cadastrado nos recebíveis soma as parcelas; sem ele (retrato antigo) vale o valor do pedido', () => {
  const l = (extra: Partial<PedidoCancelado>) => ({ ...calcularCancelados([{ ...pedido(1, extra), dataCancelamento: null, origemData: null }])[0] });
  assert.equal(somarCancelados([l({ valorCadastrado: 500 }), l({ valorTotal: 300 })]).valorCadastrado, 800);
});

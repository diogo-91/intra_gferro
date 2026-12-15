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
  assert.equal(l.saldoNegativo, 83.3); // sem valor cadastrado informado não há diferença: só a comissão
  assert.equal(somarCancelados([l, l]).saldoNegativo, 166.6);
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

test('saldo negativo é só pago − cadastrado + comissão, com o cadastrado informado na tela', () => {
  const calc = (extra: Partial<PedidoCancelado>) => calcularCancelados([{ ...pedido(9, { valorFrete: 0, ...extra }), dataCancelamento: null, origemData: null }])[0];
  // pagou 500, cadastrado 430: 70 + 2% de 500
  const a = calc({ valorRecebido: 500, valorCadastrado: 430, cadastradoInformado: true });
  assert.equal(a.comissao, 10);
  assert.equal(a.saldoNegativo, 80);
  // cadastrado igual ou maior que o pago: só a comissão
  assert.equal(calc({ valorRecebido: 500, valorCadastrado: 500, cadastradoInformado: true }).saldoNegativo, 10);
  assert.equal(calc({ valorRecebido: 500, valorCadastrado: 900, cadastradoInformado: true }).saldoNegativo, 10);
  // soma das parcelas (não informado): não gera diferença
  assert.equal(calc({ valorRecebido: 500, valorCadastrado: 100 }).saldoNegativo, 10);
});

test('valor cadastrado informado na tela vale mais que a soma das parcelas, e a diferença some ao apagar', async () => {
  const pasta = await mkdtemp(path.join(os.tmpdir(), 'cancelados-'));
  const c = criarCancelados({ nomus: async () => [pedido(1, { valorRecebido: 500, valorCadastrado: 500 }), pedido(2, { valorRecebido: 0, valorTotal: 330, valorCadastrado: 0 }), pedido(3, { valorRecebido: 0.07, valorTotal: 0.07, valorCadastrado: 0 })], pcp: async () => new Map(), hoje: () => '2026-12-14', pasta: () => pasta });
  try {
    await c.atualizar();
    // 2 e 3 não têm dinheiro nenhum (nada pago, nada cadastrado): ficam fora da lista
    let r = await c.montar();
    assert.deepEqual(r.pedidos.map((p) => p.numero), [1]);
    assert.deepEqual(r.semValor, ['PD 02', 'PD 03']);
    await c.informarCadastrado(1, 430, 'Teste');
    r = await c.montar();
    assert.deepEqual([r.pedidos[0].valorCadastrado, r.pedidos[0].cadastradoInformado], [430, true]);
    assert.equal(calcularCancelados(r.pedidos)[0].saldoNegativo, 93.5); // 70 de diferença + 10 (2% de 500) + 13,50 do frete de 150
    await c.informarCadastrado(2, 120.5, 'Teste'); // com valor cadastrado o pedido volta à lista
    assert.deepEqual((await c.montar()).pedidos.map((p) => p.numero), [1, 2]);
    await c.informarCadastrado(1, null, 'Teste');
    assert.equal((await c.montar()).pedidos[0].cadastradoInformado, false);
    await assert.rejects(c.informarCadastrado(1, -5, 'Teste'), /valor válido/);
    await assert.rejects(c.informarCadastrado('1', 5, 'Teste'), /Pedido inválido/);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('o total do cadastrado nos recebíveis soma as parcelas; sem ele (retrato antigo) vale o valor do pedido', () => {
  const l = (extra: Partial<PedidoCancelado>) => ({ ...calcularCancelados([{ ...pedido(1, extra), dataCancelamento: null, origemData: null }])[0] });
  assert.equal(somarCancelados([l({ valorCadastrado: 500 }), l({ valorTotal: 300 })]).valorCadastrado, 800);
});

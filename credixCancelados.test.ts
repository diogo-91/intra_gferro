import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canceladoNoNomus, canceladoNoPcp, esquecerCancelados, pedidosCancelados } from './credixCancelados';

const pedido = (n: number, ...status: number[]) => ({ id: n, codigoPedido: `PD ${String(n).padStart(5, '0')}`, dataEmissao: '01/12/2026', valorTotal: 1, itens: status.map((s) => ({ status: s })) });

test('cancelado no Nomus só quando todos os itens estão cancelados ou devolvidos', () => {
  assert.equal(canceladoNoNomus([{ status: 6 }, { status: 8 }]), true);
  assert.equal(canceladoNoNomus([{ status: 6 }, { status: 2 }]), false);
  assert.equal(canceladoNoNomus([]), false);
});

test('cancelado no PCP só quando nenhum item está aberto nem entregue', () => {
  assert.equal(canceladoNoPcp({ total: 2, abertos: 0, entregues: 0 }), true);
  assert.equal(canceladoNoPcp({ total: 2, abertos: 1, entregues: 0 }), false);
  assert.equal(canceladoNoPcp({ total: 2, abertos: 0, entregues: 1 }), false);
  assert.equal(canceladoNoPcp(undefined), false);
});

test('junta Nomus e PCP, guarda o resultado e usa a outra fonte se uma falhar', async () => {
  esquecerCancelados();
  let consultasNomus = 0;
  const fontes = {
    nomus: async (codigos: string[]) => { consultasNomus++; assert.ok(codigos.every((c) => /^PD \d{5}$/.test(c))); return [pedido(2153, 6), pedido(2081, 2)]; },
    pcp: async () => new Map([[2402, { total: 1, abertos: 0, entregues: 0 }], [2081, { total: 1, abertos: 1, entregues: 0 }]]),
  };
  assert.deepEqual((await pedidosCancelados([2153, 2081, 2402, 2124, 2153], fontes)).sort(), [2153, 2402]);
  await pedidosCancelados([2153, 2081], fontes);
  assert.equal(consultasNomus, 1); // segunda vez saiu do que estava guardado

  esquecerCancelados();
  const semNomus = { nomus: async () => { throw new Error('fora do ar'); }, pcp: fontes.pcp };
  assert.deepEqual(await pedidosCancelados([2153, 2402], semNomus), [2402]);
});

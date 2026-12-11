import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linhasDoCsv, lerData, lerNumero, montarCsv, pedidosDaPlanilha, periodoAnterior, periodoPadrao, resumoDaCarteira, type Pedido } from './dados';

const pedido = (extra: Partial<Pedido>): Pedido => ({ id: 1, name: 'P', clientId: null, walletId: null, launch: '2026-12-01', pay: '2026-12-05', total: 100, net: 95, paid: false, ...extra });

test('carteira só fica 100% quando todos os pedidos estão pagos', () => {
  assert.deepEqual([resumoDaCarteira([]).pct, resumoDaCarteira([]).quitada], [0, false]);
  const parcial = resumoDaCarteira([pedido({ paid: true, total: 999 }), pedido({ total: 1 })]);
  assert.equal(parcial.pct, 99); // nunca arredonda para 100 enquanto falta pedido
  assert.equal(parcial.quitada, false);
  assert.deepEqual([parcial.pago, parcial.emAberto], [999, 1]);
  assert.equal(resumoDaCarteira([pedido({ paid: true }), pedido({ paid: true })]).pct, 100);
  assert.equal(resumoDaCarteira([pedido({ total: 0 }), pedido({ total: 0, paid: true })]).pct, 50);
});

test('períodos: padrão pelo mês dos pedidos e o anterior com a mesma duração', () => {
  assert.deepEqual(periodoPadrao([pedido({ launch: '2026-11-10' }), pedido({ launch: '2026-12-20' })]), ['2026-11-01', '2026-12-31']);
  assert.deepEqual(periodoAnterior('2026-12-01', '2026-12-10'), ['2026-11-21', '2026-11-30']);
  assert.equal(periodoAnterior('', '2026-12-10'), null);
});

test('leitura de datas e valores de planilha', () => {
  assert.equal(lerData(new Date('2026-12-01T00:00:00.000Z')), '2026-12-01');
  assert.equal(lerData('05/04/25'), '2025-04-05');
  assert.equal(lerData('2025-4-5'), '2025-04-05');
  assert.equal(lerData('lixo'), '');
  assert.equal(lerNumero('R$ 1.234,56'), 1234.56);
  assert.equal(lerNumero(820.5), 820.5);
  assert.ok(Number.isNaN(lerNumero('')));
});

test('planilha: acha as colunas pelo nome e ignora linha sem valor', () => {
  const { pedidos, ignoradas } = pedidosDaPlanilha([
    ['Pedido', 'Cliente', 'Data de Lançamento', 'Data de Pagamento', 'Valor total do pedido', 'Valor líquido', 'Status de pagamento'],
    [2153, 'ADI MERCADANTES', new Date('2026-12-01T00:00:00.000Z'), null, 6555, 6227.25, null],
    ['Pedido 2', 'Ana', '21/04/2025', '26/04/2025', '820,50', '', 'Pago'],
    ['sem valor', 'Beto', '01/01/2026', '', '', '', ''],
    [null, null, null, null, null, null, null],
  ], '2026-12-11');
  assert.equal(ignoradas, 1);
  assert.deepEqual(pedidos[0], { name: '2153', clientName: 'ADI MERCADANTES', launch: '2026-12-01', pay: '2026-12-01', total: 6555, net: 6227.25, paid: false });
  assert.deepEqual(pedidos[1], { name: 'Pedido 2', clientName: 'Ana', launch: '2025-04-21', pay: '2025-04-26', total: 820.5, net: 820.5, paid: true });
});

test('CSV: lê com aspas e separador ; ou , e escreve do jeito que o Excel brasileiro abre', () => {
  assert.deepEqual(linhasDoCsv('Pedido;Cliente;Valor\r\n"A;B";Ana;10,5\r\nC;"Di ""D""";2\r\n'), [['Pedido', 'Cliente', 'Valor'], ['A;B', 'Ana', '10,5'], ['C', 'Di "D"', '2']]);
  assert.deepEqual(linhasDoCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.equal(montarCsv([['Nome', 'Valor'], ['Ana; "X"', 10.5]]), '﻿Nome;Valor\r\n"Ana; ""X""";10,5\r\n');
});

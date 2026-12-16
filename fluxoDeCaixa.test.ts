import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarFluxoDeCaixa } from './fluxoDeCaixa';
import { agruparPorMes, diasDoPeriodo, somarEntradasPorDia } from './src/fluxoDeCaixa';

test('período: 100 dias seguidos, agrupados por mês com o ano', () => {
  const dias = diasDoPeriodo('2026-12-01', 100);
  assert.equal(dias.length, 100);
  assert.equal(dias[99], '2027-03-10');
  assert.deepEqual(agruparPorMes(dias).map((m) => [m.nome, m.dias.length]), [['Dezembro 2026', 31], ['Janeiro 2027', 31], ['Fevereiro 2027', 28], ['Março 2027', 10]]);
});

test('vendas do dia: soma o dinheiro que entrou e conta cada pedido uma vez', () => {
  const porDia = somarEntradasPorDia([{ dia: '2026-12-02', numero: 10, valor: 0.1 }, { dia: '2026-12-02', numero: 10, valor: 0.2 }, { dia: '2026-12-02', numero: 11, valor: 100 }, { dia: '2026-12-03', numero: 10, valor: 50 }]);
  assert.deepEqual(porDia, { '2026-12-02': { valor: 100.3, pedidos: 2 }, '2026-12-03': { valor: 50, pedidos: 1 } });
});

test('a tela não espera o Nomus: primeiro "carregando", depois os valores', async () => {
  const pedidas: string[][] = [];
  const fluxo = criarFluxoDeCaixa({ hoje: () => '2026-12-16', nomus: async (inicio, fim) => { pedidas.push([inicio, fim]); return [{ dia: '2026-12-02', numero: 10, valor: 500 }]; } });
  assert.equal((await fluxo.vendas('2026-12-01')).carregando, true);
  await fluxo.ler('2026-12-01');
  const pronto = await fluxo.vendas('2026-12-01');
  assert.deepEqual(pronto.porDia, { '2026-12-02': { valor: 500, pedidos: 1 } });
  assert.deepEqual(pedidas[0], ['2026-12-01', '2026-12-16']);
  assert.deepEqual((await fluxo.vendas('2027-01-01')).porDia, {});
});

test('falha do Nomus vira erro, e o pedido seguinte tenta de novo', async () => {
  let vez = 0;
  const fluxo = criarFluxoDeCaixa({ hoje: () => '2026-12-16', nomus: async () => { if (++vez === 1) throw new Error('429'); return []; } });
  await fluxo.vendas('2026-12-01');
  await new Promise((r) => setTimeout(r, 5));
  await assert.rejects(fluxo.vendas('2026-12-01'), /Nomus/);
  assert.equal((await fluxo.vendas('2026-12-01')).carregando, true);
  await assert.rejects(fluxo.vendas('ontem'), /data inicial/);
});

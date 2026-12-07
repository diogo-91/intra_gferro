import test from 'node:test';
import assert from 'node:assert/strict';
import { metasDoMes } from './metasVendas';

const dezembro = { petter: 500000, lucas: 350000, paulo: 600000, correa: 350000, tatui: 350000 };
const fevereiro = { ...dezembro, petter: 800000 };
const salvas = { '2026-12': dezembro, '2027-02': fevereiro };

test('mês salvo usa o que está na tela', () => {
  assert.deepEqual(metasDoMes(salvas, '2026-12'), dezembro);
  assert.deepEqual(metasDoMes(salvas, '2027-02'), fevereiro);
});

test('mês sem meta salva repete o último salvo antes dele', () => {
  assert.deepEqual(metasDoMes(salvas, '2027-01'), dezembro);
  assert.deepEqual(metasDoMes(salvas, '2027-06'), fevereiro);
  assert.deepEqual(metasDoMes(salvas, '2026-10'), dezembro); // antes do primeiro salvo: o primeiro
});

test('loja que não está no último mês salvo vem do anterior que a tem', () => {
  assert.equal(metasDoMes({ '2026-12': dezembro, '2027-01': { petter: 1 } }, '2027-01').paulo, 600000);
});

test('sem nada salvo, vale o valor fixo da loja', () => {
  assert.equal(metasDoMes({}, '2026-12').petter, 650000);
});

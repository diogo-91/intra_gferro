import test from 'node:test';
import assert from 'node:assert/strict';
import { DEPARTAMENTOS, PESSOAS_PADRAO, aplicarMovimentos, iniciais } from './organograma';

test('a organização inicial tem os 29 funcionários, cada um com id único e departamento válido', () => {
  assert.equal(PESSOAS_PADRAO.length, 29);
  assert.equal(new Set(PESSOAS_PADRAO.map((p) => p.id)).size, 29);
  assert.ok(PESSOAS_PADRAO.every((p) => DEPARTAMENTOS.some((d) => d.id === p.depto)));
  const contar = (d: string) => PESSOAS_PADRAO.filter((p) => p.depto === d).length;
  assert.deepEqual(
    ['encarregado', 'pintura', 'corte-forro', 'colagem-eps', 'maquina-eps', 'logistica', 'almoxarifado', 'empilhadeira'].map(contar),
    [1, 7, 3, 6, 2, 7, 1, 2],
  );
});

test('arrastar muda só o departamento de quem foi movido', () => {
  const daniel = PESSOAS_PADRAO.find((p) => p.nome === 'Daniel')!;
  const novo = aplicarMovimentos(PESSOAS_PADRAO, [{ id: daniel.id, depto: 'logistica' }]);
  assert.equal(novo.find((p) => p.id === daniel.id)!.depto, 'logistica');
  assert.equal(novo.filter((p) => p.depto === 'pintura').length, 6);
  assert.equal(novo.length, PESSOAS_PADRAO.length);
  // não altera a lista original
  assert.equal(PESSOAS_PADRAO.find((p) => p.id === daniel.id)!.depto, 'pintura');
});

test('movimento inválido é recusado inteiro', () => {
  const id = PESSOAS_PADRAO[0].id;
  assert.throws(() => aplicarMovimentos(PESSOAS_PADRAO, [{ id, depto: 'cozinha' }]), { status: 400 });
  assert.throws(() => aplicarMovimentos(PESSOAS_PADRAO, [{ id: 'ninguem', depto: 'pintura' }]), { status: 400 });
  assert.throws(() => aplicarMovimentos(PESSOAS_PADRAO, []), { status: 400 });
  assert.throws(() => aplicarMovimentos(PESSOAS_PADRAO, 'x'), { status: 400 });
});

test('iniciais usam a primeira e a última palavra do nome', () => {
  assert.equal(iniciais('Daniel'), 'D');
  assert.equal(iniciais('Paulo Cesar'), 'PC');
  assert.equal(iniciais('Ricardo de Souza Nunes'), 'RN');
});

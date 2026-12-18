import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { lerImpressas, marcarImpressa } from './ordensImpressas';
import { achouNaBusca, ordensDoQuadro, situacaoDaOrdem } from './src/utils/ordensImpressas';

const card = (extra: Record<string, unknown> = {}) =>
  ({ idOrdem: 1, nomeOrdem: 'OS 00001 - 001', pedido: 'PD 00010', coluna: 'CORTE', status: 'AGUARDANDO', etapasConcluidas: 0, totalEtapas: 3, tempoGravadoMs: 0, statusOrdem: 'Confirmada', statusItemPedido: 2, ...extra }) as any;

test('situação da ordem', () => {
  assert.equal(situacaoDaOrdem(card()), 'aguardando');
  assert.equal(situacaoDaOrdem(card({ status: 'EM_PRODUCAO' })), 'processo');
  assert.equal(situacaoDaOrdem(card({ status: 'PARADO' })), 'processo');
  assert.equal(situacaoDaOrdem(card({ etapasConcluidas: 1 })), 'processo');
  assert.equal(situacaoDaOrdem(card({ status: 'CONCLUIDO', etapasConcluidas: 3 })), 'finalizada');
  assert.equal(situacaoDaOrdem(card({ statusOrdem: 'Encerrada' })), 'finalizada');
  assert.equal(situacaoDaOrdem(card({ statusItemPedido: 4 })), 'finalizada');
  assert.equal(situacaoDaOrdem(card({ statusOrdem: 'Cancelada' })), 'cancelada');
  assert.equal(situacaoDaOrdem(card({ status: 'CONCLUIDO', statusItemPedido: 6 })), 'cancelada');
});

test('lista as ordens das três partes do quadro, com a marca de impressa', () => {
  const quadro = { colunas: [{ nome: 'CORTE', cards: [card({ idOrdem: 1, status: 'EM_PRODUCAO' })] }], filaAguardando: [card({ idOrdem: 2 })], concluidos: [card({ idOrdem: 3, status: 'CONCLUIDO' })], atualizadoEm: '' };
  const r = ordensDoQuadro(quadro as any, { 2: { em: '2026-12-18T12:00:00Z', por: 'Ana' } });
  assert.deepEqual(r.map((o) => [o.idOrdem, o.situacao, o.numero, o.setor, o.impressa?.por ?? null]), [[1, 'processo', 10, 'CORTE', null], [2, 'aguardando', 10, '', 'Ana'], [3, 'finalizada', 10, '', null]]);
});

test('ordem criada pela intranet ganha pedido e produto pelo registro, ou o número pelo nome', () => {
  const quadro = { colunas: [], filaAguardando: [card({ idOrdem: 4, pedido: null, nomeOrdem: 'OS PD 02727 ITEM 10 - 001' }), card({ idOrdem: 5, pedido: null, nomeOrdem: 'OS PD 02726 ITEM 20 - 001' })], concluidos: [], atualizadoEm: '' };
  const [a, b] = ordensDoQuadro(quadro as any, {}, [{ nomeOrdem: 'OS PD 02727 ITEM 10', pedido: 'PD 02727', cliente: 'Loja', produto: 'Telha', quantidade: '12', unidade: 'M2' }]);
  assert.deepEqual([a.pedido, a.numero, a.cliente, a.produto, a.quantidade], ['PD 02727', 2727, 'Loja', 'Telha', '12']);
  assert.deepEqual([b.pedido, b.numero, b.cliente, b.produto], ['PD 02726', 2726, '', '']);
});

test('marca, desmarca e não apaga nada quando o arquivo está estragado', async () => {
  const pasta = await mkdtemp(path.join(os.tmpdir(), 'impressas-'));
  process.env.ORDENS_IMPRESSAS_ARQUIVO = path.join(pasta, 'ordens-impressas.json');
  try {
    assert.deepEqual(await lerImpressas(), {});
    await Promise.all([marcarImpressa(1, true, 'Ana'), marcarImpressa('2', true, 'Bia')]);
    assert.deepEqual(Object.keys(await lerImpressas()), ['1', '2']);
    assert.equal(await marcarImpressa(1, false, 'Ana'), null);
    assert.deepEqual(Object.keys(await lerImpressas()), ['2']);
    await assert.rejects(marcarImpressa('x', true, 'Ana'), /inválida/);
    await assert.rejects(marcarImpressa(1, 'sim', 'Ana'), /impressa/);
    await writeFile(process.env.ORDENS_IMPRESSAS_ARQUIVO, '{estragado');
    await assert.rejects(marcarImpressa(3, true, 'Ana'), /Não foi possível ler/);
  } finally {
    delete process.env.ORDENS_IMPRESSAS_ARQUIVO;
    await rm(pasta, { recursive: true, force: true });
  }
});

test('busca por pedido, ordem de serviço ou cliente, com ou sem zeros à esquerda', () => {
  const acha = (busca: string) => achouNaBusca(busca, 1995, ['OS 02251 - 001'], 'Maria Souza');
  for (const busca of ['', '1995', 'PD 01995', 'pd1995', 'os 2251', '02251', 'maria']) assert.equal(acha(busca), true, busca);
  for (const busca of ['2001', 'os 9999', 'joão']) assert.equal(acha(busca), false, busca);
});


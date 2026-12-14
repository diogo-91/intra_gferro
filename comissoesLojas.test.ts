import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { lerComissoesLojas, salvarComissoesLojas } from './comissoesLojas';
import { mesesComDados, resumoDoMes, somarLinhas, validarDados } from './src/comissoesLojas';

const pedido = (extra: object) => ({
  loja: 'paulo', mes: '2026-11', vendedor: 'Ana', data: '2026-11-03', pedido: 'PD1', venda: 1000, recebido: 500,
  parafusosUn: 0, parafusosValor: 0, frete: 0, comissaoFrete: 0, termo: '', comissaoPedido: 0, ...extra,
});
const arquivo = {
  versao: 1, geradoEm: '2026-12-14T11:00:00', lojas: [{ id: 'paulo', nome: 'Unidade 3 — Fábrica' }],
  vendedores: [
    // A fórmula da planilha só somou um dos dois pedidos: a tela mostra o que está na célula, sem recalcular.
    { loja: 'paulo', mes: '2026-11', vendedor: 'Ana', taxa: 0.02, vendas: 3000, recebido: 500, comissao: 10, comissaoFrete: 13.5, outros: [250] },
    { loja: 'paulo', mes: '2026-11', vendedor: 'Vazio', taxa: 0.02, vendas: 0, recebido: 0, comissao: 0, comissaoFrete: 0, outros: [] },
    { loja: 'paulo', mes: '2026-12', vendedor: 'Ana', taxa: null, vendas: 1000, recebido: 500, comissao: null, comissaoFrete: 0, outros: [] },
  ],
  pedidos: [pedido({ comissaoFrete: 13.5, comissaoPedido: 30 }), pedido({ pedido: 'PD2', venda: 2000, recebido: 1000 }), pedido({ pedido: 'PD3', mes: '2026-12' })],
  avisos: [],
};

test('mostra os valores que estão na planilha, sem recalcular', () => {
  const dados = validarDados(arquivo);
  assert.deepEqual(mesesComDados(dados), ['2026-11', '2026-12']);
  const [ana, ...resto] = resumoDoMes(dados, '2026-11');
  assert.equal(resto.length, 0, 'bloco sem pedidos fica de fora');
  assert.deepEqual([ana.vendas, ana.recebido, ana.comissao, ana.comissaoFrete, ana.outros, ana.porPedido], [3000, 500, 10, 13.5, 250, 30]);
  const [dezembro] = resumoDoMes(dados, '2026-12');
  assert.equal(dezembro.comissao, null);
  assert.equal(somarLinhas([ana, dezembro]).comissao, 10);
});

test('recusa arquivo que não é o de comissões e descarta campos a mais', () => {
  assert.throws(() => validarDados({}), /inválido/);
  assert.throws(() => validarDados({ ...arquivo, pedidos: [] }), /nenhum pedido/);
  assert.throws(() => validarDados({ ...arquivo, pedidos: [pedido({ venda: '10' })] }), /número inválido/);
  assert.throws(() => validarDados({ ...arquivo, pedidos: [pedido({ mes: '2026-13' })] }), /mês inválido/);
  const limpo = validarDados({ ...arquivo, pedidos: [pedido({ cpf: '000' })] });
  assert.equal('cpf' in limpo.pedidos[0], false);
});

test('guarda o envio e um arquivo inválido não apaga o anterior', async () => {
  const pasta = await mkdtemp(path.join(tmpdir(), 'comissoes-lojas-'));
  const destino = path.join(pasta, 'comissoes-lojas.json');
  try {
    assert.equal(await lerComissoesLojas(destino), null);
    await salvarComissoesLojas(arquivo, 'Teste', destino);
    await assert.rejects(salvarComissoesLojas({ versao: 2 }, 'Teste', destino));
    const lido = await lerComissoesLojas(destino);
    assert.equal(lido?.enviadoPor, 'Teste');
    assert.equal(lido?.dados.pedidos.length, 3);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as c from './credix';

const eu = { email: 'a@gferro.test', nome: 'Ana' };
const outro = { email: 'b@gferro.test', nome: 'Beto' };
const pasta = mkdtempSync(path.join(tmpdir(), 'credix-'));
process.env.CREDIX_ARQUIVO = path.join(pasta, 'credix.json');
const reiniciar = (env: Record<string, string> = {}) => {
  for (const k of ['CREDIX_PAYMENT_PROVIDER', 'MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET', 'NODE_ENV', 'CREDIX_ALLOW_SIMULATION']) delete process.env[k];
  Object.assign(process.env, env);
  c.reiniciarCredix();
  rmSync(process.env.CREDIX_ARQUIVO!, { force: true });
};
const rejeita = (p: Promise<unknown>, status: number, texto?: RegExp) => assert.rejects(p, (e: any) => e instanceof c.ApiError && e.status === status && (!texto || texto.test(e.message)));
const pedido = (extra = {}) => ({ name: 'Pedido 1', launch: '2026-12-01', pay: '2026-12-05', total: 1000.5, net: 950, paid: false, ...extra });

test('cadastros: clientes, carteiras e pedidos com as regras do Credix', async () => {
  reiniciar();
  const cli = await c.criarCliente({ name: 'Mariana', email: 'm@x.com' });
  assert.equal(cli.active, true);
  assert.equal((await c.acharOuCriarCliente({ name: 'MARIANA' })).id, cli.id);
  assert.equal((await c.acharOuCriarCliente({ name: 'Novo' })).email, '—');
  await rejeita(c.criarCliente({ name: '  ' }), 400, /obrigatório/);

  const cart = await c.criarCarteira({ name: 'Abril' });
  await rejeita(c.criarCarteira({ name: 'abril' }), 409);
  await rejeita(c.renomearCarteira(999, { name: 'x' }), 404);

  await rejeita(c.criarPedidos([pedido(), pedido({ launch: '2026-13-40' })]), 400, /Data inválida/);
  assert.equal((await c.listarPedidos()).length, 0, 'nada é gravado se um dos pedidos for inválido');
  await rejeita(c.criarPedidos(pedido({ total: -5 })), 400, /Valor inválido/);
  await rejeita(c.criarPedidos(pedido({ clientId: 99 })), 400, /Cliente não encontrado/);
  await c.criarPedidos([pedido({ name: 'A', clientId: cli.id, walletId: cart.id }), pedido({ name: 'B' })]);
  const lista = await c.listarPedidos();
  assert.deepEqual(lista.map((p) => p.name), ['A', 'B'], 'o primeiro da lista fica no topo');
  assert.equal(lista[0].total, 1000.5);

  assert.deepEqual(await c.moverParaCarteira(cart.id, { unassigned: true }), { ok: true, moved: 1 });
  await c.excluirCliente(cli.id);
  assert.equal((await c.listarPedidos()).find((p) => p.name === 'A')!.clientId, null);
  assert.deepEqual(await c.excluirCarteira(cart.id), { ok: true, deletedOrders: 2 });
  assert.equal((await c.listarPedidos()).length, 0);
});

test('configurações: padrão, validação e restauração', async () => {
  reiniciar();
  assert.equal((await c.lerConfiguracao(eu)).name, 'Ana');
  await rejeita(c.gravarConfiguracao({ pageSize: 7 }, eu), 400, /por página/);
  const cfg: any = await c.gravarConfiguracao({ pageSize: 20, company: 'GFERRO', lixo: 'x' }, eu);
  assert.equal(cfg.pageSize, 20); assert.equal(cfg.company, 'GFERRO'); assert.equal('lixo' in cfg, false);
  assert.equal(((await c.restaurarConfiguracao(eu)) as any).pageSize, 10);
});

test('loja simulada: carrinho, PIX, baixa, histórico por usuário', async () => {
  reiniciar();
  await c.criarPedidos([pedido({ name: 'A', total: 100 }), pedido({ name: 'B', total: 50.25 }), pedido({ name: 'Pago', paid: true })]);
  const [pa, pb, pago] = await c.listarPedidos();
  await rejeita(c.adicionarAoCarrinho({ orderId: pago.id }), 409, /já está pago/);
  await rejeita(c.finalizarCompra(eu), 400, /vazio/);
  await c.adicionarAoCarrinho({ orderIds: [pa.id, pb.id, pago.id] });
  const cart = await c.adicionarAoCarrinho({ orderId: pa.id });
  assert.equal(cart.items.length, 2); assert.equal(cart.total, 150.25);

  const r = await c.finalizarCompra(eu);
  assert.equal(r.payment.status, 'pending'); assert.equal(r.payment.total, 150.25); assert.ok(r.payment.pix?.code); assert.equal(r.checkout.simulated, true);
  const segunda = await c.finalizarCompra(eu); // refazer cancela o PIX anterior
  assert.equal((await c.verPagamento(r.payment.id, eu)).status, 'cancelled');
  await rejeita(c.verPagamento(segunda.payment.id, outro), 404);
  assert.equal((await c.listarPagamentos(outro)).length, 0);

  await c.simularPagamento(segunda.payment.id, 'approved', eu);
  assert.deepEqual((await c.listarPedidos()).filter((p) => p.paid).map((p) => p.name).sort(), ['A', 'B', 'Pago']);
  assert.equal((await c.verCarrinho()).items.length, 0);
  await rejeita(c.cancelarPagamento(segunda.payment.id, eu), 409);
  await rejeita(c.simularPagamento(segunda.payment.id, 'oi', eu), 400);
  JSON.parse(readFileSync(process.env.CREDIX_ARQUIVO!, 'utf-8'));
});

test('em produção, a simulação não existe', async () => {
  reiniciar({ NODE_ENV: 'production' });
  await c.criarPedidos(pedido());
  await c.adicionarAoCarrinho({ orderId: (await c.listarPedidos())[0].id });
  const r = await c.finalizarCompra(eu);
  assert.equal(r.checkout.simulated, false);
  await rejeita(c.simularPagamento(r.payment.id, 'approved', eu), 404);
});

test('Mercado Pago: cria o PIX, confere valor no aviso e valida a assinatura', async () => {
  reiniciar({ CREDIX_PAYMENT_PROVIDER: 'mercadopago', MP_ACCESS_TOKEN: 'APP_USR-segredo', MP_WEBHOOK_SECRET: 'chave' });
  const chamadas: { m: string; url: string; corpo: any }[] = [];
  let remoto: any = { id: 777, status: 'pending', transaction_amount: 100, external_reference: '1' };
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any, o: any = {}) => {
    chamadas.push({ m: o.method, url: String(url), corpo: o.body ? JSON.parse(o.body) : undefined });
    assert.equal(o.headers.Authorization, 'Bearer APP_USR-segredo');
    const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
    if (o.method === 'POST') return ok({ id: 777, date_of_expiration: '2030-01-01T10:00:00.000-03:00', point_of_interaction: { transaction_data: { qr_code: '0002012658pix', qr_code_base64: 'QR==' } } });
    return ok(remoto);
  }) as typeof fetch;
  try {
    await c.criarPedidos(pedido({ name: 'A', total: 100 }));
    await c.adicionarAoCarrinho({ orderId: (await c.listarPedidos())[0].id });
    const r = await c.finalizarCompra(eu);
    assert.equal(r.checkout.simulated, false);
    assert.equal(r.payment.pix?.code, '0002012658pix');
    assert.deepEqual([chamadas[0].corpo.transaction_amount, chamadas[0].corpo.external_reference, chamadas[0].corpo.payment_method_id], [100, '1', 'pix']);
    await rejeita(c.simularPagamento(r.payment.id, 'approved', eu), 404);

    const assina = (id: string, ts = '1700000000') => ({ 'x-request-id': 'req1', 'x-signature': `ts=${ts},v1=${createHmac('sha256', 'chave').update(`id:${id};request-id:req1;ts:${ts};`).digest('hex')}` });
    await rejeita(c.receberAvisoMp({ 'x-signature': 'ts=1,v1=errado' }, { type: 'payment', data: { id: '777' } }, {}), 401);
    remoto = { ...remoto, status: 'approved', transaction_amount: 1 }; // valor diferente: não baixa
    await c.receberAvisoMp(assina('777'), { type: 'payment', data: { id: '777' } }, {});
    assert.equal((await c.verPagamento(r.payment.id, eu)).status, 'pending');
    remoto = { ...remoto, transaction_amount: 100 };
    await c.receberAvisoMp(assina('777'), {}, { type: 'payment', 'data.id': '777' });
    assert.equal((await c.verPagamento(r.payment.id, eu)).status, 'approved');
    assert.equal((await c.listarPedidos())[0].paid, true);
  } finally {
    globalThis.fetch = original;
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('pedido pode ser marcado como produzido e entregue à mão', async () => {
  reiniciar();
  await c.criarPedidos(pedido({ name: '2124' }));
  const [p] = await c.listarPedidos();
  assert.equal(p.produced, false);
  assert.equal((await c.alterarPedido(p.id, { produced: true })).produced, true);
  assert.equal((await c.alterarPedido(p.id, { paid: true })).produced, true); // outra alteração não desmarca
  assert.equal((await c.alterarPedido(p.id, { produced: false })).produced, false);
});

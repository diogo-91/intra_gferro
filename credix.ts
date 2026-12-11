// Dashboard > Credix: carteiras de pedidos, clientes, loja (PIX pelo Mercado Pago) e configurações.
// Veio do sistema Credix (Python + SQLite), com as mesmas regras. Aqui o login é o da intranet e os dados ficam em
// data/credix.json. Cada operação de gravação roda de ponta a ponta sem `await` no meio (o Node executa uma por vez),
// e as chamadas ao Mercado Pago ficam fora delas.

import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';

export class ApiError extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}
class MpError extends ApiError {
  constructor(public mpStatus: number, mensagem: string) { super(502, mensagem); }
}

export interface Usuario { email: string; nome: string }

interface Cliente { id: number; name: string; email: string; doc: string; phone: string; city: string; active: boolean; since: string }
interface Carteira { id: number; name: string; createdAt: string }
interface Pedido { id: number; name: string; clientId: number | null; walletId: number | null; launch: string; pay: string; totalCents: number; netCents: number; paid: boolean; produced?: boolean }
interface ItemDePagamento { orderId: number | null; name: string; amountCents: number }
interface Pagamento {
  id: number; status: 'pending' | 'approved' | 'rejected' | 'cancelled'; totalCents: number; provider: string; providerRef: string | null;
  createdAt: string; paidAt: string | null; pixCode: string | null; pixQr: string | null; expiresAt: string | null;
  userEmail: string | null; username: string | null; items: ItemDePagamento[];
}
interface Estado {
  seq: { clients: number; wallets: number; orders: number; payments: number };
  clients: Cliente[]; wallets: Carteira[]; orders: Pedido[]; cart: { orderId: number; addedAt: string }[]; payments: Pagamento[];
  settings: Record<string, unknown>;
}

export const CONFIG_PADRAO = {
  name: '', role: 'Administrador', email: '', phone: '', company: 'Credix Soluções Financeiras Ltda', cnpj: '', financeEmail: '', companyCity: '',
  pageSize: 10, confirmDelete: true, notifBell: true, notifUnpaid: true, notifClients: true, notifWeekly: false,
};

// ---------------------------------------------------------------- ambiente
const ambiente = () => {
  const provedor = (process.env.CREDIX_PAYMENT_PROVIDER || 'simulado').trim().toLowerCase();
  const token = (process.env.MP_ACCESS_TOKEN || '').trim();
  const publicado = process.env.NODE_ENV === 'production';
  return {
    provedor, token, publicado,
    segredo: (process.env.MP_WEBHOOK_SECRET || '').trim(),
    urlAviso: (process.env.MP_NOTIFICATION_URL || '').trim(),
    emailPagador: (process.env.MP_PAYER_EMAIL || '').trim(),
    validadePixMin: Number(process.env.CREDIX_PIX_TTL_MIN) || 30,
    // Credencial de teste nunca recebe dinheiro de verdade: libera o botão "Simular pagamento" (nunca com credencial de produção).
    simulacao: (provedor === 'simulado' || (provedor === 'mercadopago' && token.startsWith('TEST-'))) && (!publicado || process.env.CREDIX_ALLOW_SIMULATION === '1'),
  };
};
const MP_API = 'https://api.mercadopago.com';

// ---------------------------------------------------------------- armazenamento
const arquivo = () => process.env.CREDIX_ARQUIVO || path.join(process.cwd(), 'data', 'credix.json');
const vazio = (): Estado => ({ seq: { clients: 0, wallets: 0, orders: 0, payments: 0 }, clients: [], wallets: [], orders: [], cart: [], payments: [], settings: {} });

let estado: Estado | null = null;
let carregando: Promise<Estado> | null = null;
let gravacao: Promise<unknown> = Promise.resolve();

async function dados(): Promise<Estado> {
  if (estado) return estado;
  carregando ??= readFile(arquivo(), 'utf-8').then(
    (texto) => ({ ...vazio(), ...JSON.parse(texto) }),
    (erro: any) => {
      // Arquivo estragado não pode virar "vazio": a próxima gravação apagaria tudo.
      if (erro?.code === 'ENOENT') return vazio();
      throw new ApiError(500, 'Não foi possível ler os dados do Credix (data/credix.json).');
    },
  ).then((e) => (estado = e), (erro) => { carregando = null; throw erro; });
  return carregando;
}

/** Guarda o que está em memória no arquivo (uma gravação por vez, trocando o arquivo inteiro de uma vez). */
function salvar(): Promise<void> {
  const foto = JSON.stringify(estado);
  const proxima = gravacao.then(async () => {
    await mkdir(path.dirname(arquivo()), { recursive: true });
    await writeFile(`${arquivo()}.tmp`, foto, 'utf-8');
    await rename(`${arquivo()}.tmp`, arquivo());
  });
  gravacao = proxima.catch(() => undefined);
  return proxima;
}

/** Só para os testes: esquece o que está em memória. */
export function reiniciarCredix() { estado = null; carregando = null; }

const agora = () => {
  const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
};
const hoje = () => agora().slice(0, 10);

// ---------------------------------------------------------------- validação
function txt(v: unknown, campo: string, obrigatorio = false, max = 200): string {
  const t = v == null ? '' : String(v).trim();
  if (obrigatorio && !t) throw new ApiError(400, `O campo '${campo}' é obrigatório.`);
  if (t.length > max) throw new ApiError(400, `O campo '${campo}' é muito longo.`);
  return t;
}
function data(v: unknown, campo: string): string {
  const t = txt(v, campo, true);
  const d = new Date(`${t}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) throw new ApiError(400, `Data inválida em '${campo}'.`);
  return t;
}
function centavos(v: unknown, campo: string): number {
  const n = Math.round(Number(v) * 100);
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 1e13) throw new ApiError(400, `Valor inválido em '${campo}'.`);
  return n;
}
const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : Number.isInteger(Number(v)) && v !== '' && v != null ? Number(v) : NaN);

const saidaPedido = (p: Pedido) => ({ id: p.id, name: p.name, clientId: p.clientId, walletId: p.walletId, launch: p.launch, pay: p.pay, total: p.totalCents / 100, net: p.netCents / 100, paid: p.paid, produced: Boolean(p.produced) });
const saidaPagamento = (p: Pagamento) => ({
  id: p.id, status: p.status, total: p.totalCents / 100, provider: p.provider, createdAt: p.createdAt, paidAt: p.paidAt,
  pix: p.pixCode || p.pixQr ? { code: p.pixCode, qrBase64: p.pixQr, expiresAt: p.expiresAt } : null,
  userId: p.userEmail, username: p.username,
  items: p.items.map((i) => ({ orderId: i.orderId, name: i.name, amount: i.amountCents / 100 })),
});

// ---------------------------------------------------------------- clientes
function clienteDe(b: any, parcial: boolean): Partial<Cliente> {
  const out: Partial<Cliente> = {};
  if (!parcial || 'name' in b) out.name = txt(b.name, 'nome', true);
  for (const [chave, rotulo] of [['email', 'e-mail'], ['doc', 'documento'], ['phone', 'telefone'], ['city', 'cidade']] as const) {
    if (!parcial || chave in b) out[chave] = txt(b[chave], rotulo);
  }
  if (!parcial || 'active' in b) out.active = 'active' in b ? Boolean(b.active) : true;
  return out;
}

export async function listarClientes() { return [...(await dados()).clients].sort((a, b) => b.id - a.id); }

export async function acharOuCriarCliente(corpo: any) {
  const e = await dados();
  const nome = txt(corpo?.name, 'nome', true);
  let cliente = e.clients.find((c) => c.name.toLowerCase() === nome.toLowerCase());
  if (!cliente) {
    cliente = { id: ++e.seq.clients, name: nome, email: '—', doc: '—', phone: '', city: '', active: true, since: hoje() };
    e.clients.push(cliente);
    await salvar();
  }
  return cliente;
}

export async function criarCliente(corpo: any) {
  const e = await dados();
  const cliente = { id: ++e.seq.clients, ...(clienteDe(corpo ?? {}, false) as Omit<Cliente, 'id' | 'since'>), since: hoje() };
  e.clients.push(cliente);
  await salvar();
  return cliente;
}

export async function alterarCliente(id: number, corpo: any) {
  const e = await dados();
  const cliente = e.clients.find((c) => c.id === id);
  if (!cliente) throw new ApiError(404, 'Registro não encontrado.');
  Object.assign(cliente, clienteDe(corpo ?? {}, true));
  await salvar();
  return cliente;
}

export async function excluirCliente(id: number) {
  const e = await dados();
  if (!e.clients.some((c) => c.id === id)) throw new ApiError(404, 'Cliente não encontrado.');
  e.clients = e.clients.filter((c) => c.id !== id);
  e.orders.forEach((p) => { if (p.clientId === id) p.clientId = null; });
  await salvar();
  return { ok: true };
}

// ---------------------------------------------------------------- pedidos
function pedidoDe(e: Estado, b: any, parcial: boolean): Partial<Pedido> {
  const out: Partial<Pedido> = {};
  if (!parcial || 'name' in b) out.name = txt(b.name, 'pedido', true);
  if (!parcial || 'walletId' in b) {
    if (b.walletId == null || b.walletId === '') out.walletId = null;
    else {
      const id = inteiro(b.walletId);
      if (Number.isNaN(id)) throw new ApiError(400, 'Carteira inválida.');
      if (!e.wallets.some((w) => w.id === id)) throw new ApiError(400, 'Carteira não encontrada.');
      out.walletId = id;
    }
  }
  if (!parcial || 'clientId' in b) {
    if (b.clientId == null || b.clientId === '') out.clientId = null;
    else {
      const id = inteiro(b.clientId);
      if (Number.isNaN(id)) throw new ApiError(400, 'Cliente inválido.');
      if (!e.clients.some((c) => c.id === id)) throw new ApiError(400, 'Cliente não encontrado.');
      out.clientId = id;
    }
  }
  if (!parcial || 'launch' in b) out.launch = data(b.launch, 'data de lançamento');
  if (!parcial || 'pay' in b) out.pay = data(b.pay, 'data de pagamento');
  if (!parcial || 'total' in b) out.totalCents = centavos(b.total, 'valor total');
  if (!parcial || 'net' in b) out.netCents = centavos(b.net, 'valor líquido');
  if (!parcial || 'paid' in b) out.paid = Boolean(b.paid);
  // Produzido e entregue sem apontamento no Nomus: marcado à mão na carteira.
  if ('produced' in b) out.produced = Boolean(b.produced);
  return out;
}

export async function listarPedidos() { return [...(await dados()).orders].sort((a, b) => b.id - a.id).map(saidaPedido); }

export async function criarPedidos(corpo: any) {
  const e = await dados();
  const itens = Array.isArray(corpo) ? corpo : [corpo ?? {}];
  if (!itens.length || itens.length > 5000) throw new ApiError(400, 'Informe de 1 a 5000 pedidos.');
  const linhas = itens.map((i) => pedidoDe(e, i ?? {}, false)); // valida tudo antes de gravar
  // gravados do último para o primeiro: o primeiro da lista fica no topo
  for (const linha of [...linhas].reverse()) e.orders.push({ id: ++e.seq.orders, ...(linha as Omit<Pedido, 'id'>) });
  await salvar();
  return { created: linhas.length };
}

export async function alterarPedido(id: number, corpo: any) {
  const e = await dados();
  const pedido = e.orders.find((p) => p.id === id);
  if (!pedido) throw new ApiError(404, 'Registro não encontrado.');
  Object.assign(pedido, pedidoDe(e, corpo ?? {}, true));
  await salvar();
  return saidaPedido(pedido);
}

function removerPedidos(e: Estado, ids: Set<number>) {
  e.orders = e.orders.filter((p) => !ids.has(p.id));
  e.cart = e.cart.filter((c) => !ids.has(c.orderId));
  e.payments.forEach((pg) => pg.items.forEach((i) => { if (i.orderId != null && ids.has(i.orderId)) i.orderId = null; }));
}

export async function excluirPedido(id: number) {
  const e = await dados();
  if (!e.orders.some((p) => p.id === id)) throw new ApiError(404, 'Pedido não encontrado.');
  removerPedidos(e, new Set([id]));
  await salvar();
  return { ok: true };
}

// ---------------------------------------------------------------- carteiras
const nomeCarteiraIgual = (e: Estado, nome: string, ignorar?: number) => e.wallets.some((w) => w.id !== ignorar && w.name.toLowerCase() === nome.toLowerCase());

export async function listarCarteiras() { return [...(await dados()).wallets].sort((a, b) => b.id - a.id); }

export async function criarCarteira(corpo: any) {
  const e = await dados();
  const nome = txt(corpo?.name, 'nome', true, 80);
  if (nomeCarteiraIgual(e, nome)) throw new ApiError(409, 'Já existe uma carteira com esse nome.');
  const carteira = { id: ++e.seq.wallets, name: nome, createdAt: agora() };
  e.wallets.push(carteira);
  await salvar();
  return carteira;
}

export async function renomearCarteira(id: number, corpo: any) {
  const e = await dados();
  const carteira = e.wallets.find((w) => w.id === id);
  if (!carteira) throw new ApiError(404, 'Carteira não encontrada.');
  const nome = txt(corpo?.name, 'nome', true, 80);
  if (nomeCarteiraIgual(e, nome, id)) throw new ApiError(409, 'Já existe uma carteira com esse nome.');
  carteira.name = nome;
  await salvar();
  return carteira;
}

export async function excluirCarteira(id: number) {
  const e = await dados();
  if (!e.wallets.some((w) => w.id === id)) throw new ApiError(404, 'Carteira não encontrada.');
  // Os pedidos da carteira são excluídos junto (o histórico de pagamentos guarda cópia dos itens).
  const ids = new Set(e.orders.filter((p) => p.walletId === id).map((p) => p.id));
  e.payments.forEach((pg) => { if (pg.status === 'pending' && pg.items.some((i) => i.orderId != null && ids.has(i.orderId))) pg.status = 'cancelled'; });
  removerPedidos(e, ids);
  e.wallets = e.wallets.filter((w) => w.id !== id);
  await salvar();
  return { ok: true, deletedOrders: ids.size };
}

export async function moverParaCarteira(id: number, corpo: any) {
  const e = await dados();
  if (!e.wallets.some((w) => w.id === id)) throw new ApiError(404, 'Carteira não encontrada.');
  let alvo: Pedido[];
  if (corpo?.unassigned) alvo = e.orders.filter((p) => p.walletId == null);
  else {
    const ids = corpo?.orderIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 5000 || !ids.every((i) => Number.isInteger(i))) throw new ApiError(400, 'Informe os pedidos a mover.');
    const quais = new Set<number>(ids);
    alvo = e.orders.filter((p) => quais.has(p.id));
  }
  alvo.forEach((p) => { p.walletId = id; });
  await salvar();
  return { ok: true, moved: alvo.length };
}

// ---------------------------------------------------------------- configurações
function configuracao(e: Estado) {
  const out: Record<string, unknown> = { ...CONFIG_PADRAO };
  for (const chave of Object.keys(CONFIG_PADRAO)) if (chave in e.settings) out[chave] = e.settings[chave];
  return out;
}

export async function lerConfiguracao(usuario: Usuario) {
  const c = configuracao(await dados());
  // Nome e e-mail ainda não preenchidos: usa os de quem está logado.
  return { ...c, name: c.name || usuario.nome, email: c.email || usuario.email };
}

export async function gravarConfiguracao(corpo: any, usuario: Usuario) {
  const e = await dados();
  const limpo: Record<string, unknown> = {};
  for (const [chave, padrao] of Object.entries(CONFIG_PADRAO)) {
    if (!(chave in (corpo ?? {}))) continue;
    let v = corpo[chave];
    if (typeof padrao === 'boolean') v = Boolean(v);
    else if (typeof padrao === 'number') {
      v = Number(v);
      if (!Number.isInteger(v)) throw new ApiError(400, `Valor inválido em '${chave}'.`);
      if (chave === 'pageSize' && ![5, 10, 20, 50].includes(v as number)) throw new ApiError(400, 'Itens por página inválido.');
    } else v = txt(v, chave, false, 200);
    limpo[chave] = v;
  }
  Object.assign(e.settings, limpo);
  await salvar();
  return lerConfiguracao(usuario);
}

export async function restaurarConfiguracao(usuario: Usuario) {
  const e = await dados();
  e.settings = {};
  await salvar();
  return lerConfiguracao(usuario);
}

// ---------------------------------------------------------------- Mercado Pago
async function mp(metodo: string, caminho: string, corpo?: unknown, idem?: string): Promise<any> {
  const { token } = ambiente();
  if (!token) throw new ApiError(500, 'MP_ACCESS_TOKEN não está configurado no servidor.');
  let resposta: Response;
  try {
    // O token vai só no cabeçalho e nunca aparece em mensagens ou logs.
    resposta = await fetch(MP_API + caminho, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', ...(idem ? { 'X-Idempotency-Key': idem } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError(502, 'Não foi possível falar com o Mercado Pago.');
  }
  const bruto = await resposta.text();
  let json: any = {};
  try { json = bruto ? JSON.parse(bruto) : {}; } catch { /* sem JSON */ }
  if (!resposta.ok) {
    console.error(`[mercadopago] ${metodo} ${caminho} -> ${resposta.status} ${bruto.slice(0, 500)}`);
    throw new MpError(resposta.status, `Mercado Pago recusou a requisição (${resposta.status}): ${String(json.message || json.error || bruto).slice(0, 200)}`);
  }
  return json;
}

// ---------------------------------------------------------------- pagamentos
const pagamentoDe = (e: Estado, id: number, usuario?: Usuario) => {
  const p = e.payments.find((x) => x.id === id);
  // Os de outros usuários aparecem como inexistentes.
  if (!p || (usuario && p.userEmail != null && p.userEmail !== usuario.email)) throw new ApiError(404, 'Pagamento não encontrado.');
  return p;
};

/** PIX pendentes cujo QR Code venceu passam a "cancelled". */
function expirarVencidos(e: Estado) {
  const t = agora();
  e.payments.forEach((p) => { if (p.status === 'pending' && p.expiresAt && p.expiresAt < t) p.status = 'cancelled'; });
}

/**
 * ÚNICO ponto que reconhece um pagamento: marca todos os pedidos dele como PAGOS. Idempotente.
 * No Mercado Pago, só chamar depois de consultar o pagamento na API deles e ver "approved" (doProvedor = true):
 * nunca confiar só no que o navegador diz. Também reconhece um PIX pago depois de o QR expirar aqui: se o dinheiro
 * entrou, o pedido precisa ser baixado.
 */
function confirmarPagamento(e: Estado, id: number, ref: string | null = null, doProvedor = false) {
  const p = e.payments.find((x) => x.id === id);
  if (!p) throw new ApiError(404, 'Pagamento não encontrado.');
  if (p.status === 'approved') return;
  if (p.status === 'cancelled' && !doProvedor) throw new ApiError(409, 'Este pagamento foi cancelado ou expirou.');
  p.status = 'approved';
  p.paidAt = agora();
  p.providerRef = ref ?? p.providerRef;
  const ids = new Set(p.items.map((i) => i.orderId).filter((i): i is number => i != null));
  e.orders.forEach((o) => { if (ids.has(o.id)) o.paid = true; });
  e.cart = e.cart.filter((c) => !ids.has(c.orderId));
}

/** Recusado / cancelado. Um pagamento já aprovado nunca volta atrás por aqui. */
function definirStatus(e: Estado, id: number, status: Pagamento['status']) {
  const p = pagamentoDe(e, id);
  if (p.status !== 'pending' && p.status !== 'rejected') throw new ApiError(409, 'Este pagamento não pode mais ser alterado.');
  p.status = status;
}

/** Aplica ao nosso registro o status de um pagamento do Mercado Pago. Só baixa os pedidos se referência, id e VALOR conferirem. */
function aplicarPagamentoMp(e: Estado, m: any): boolean {
  const ext = String(m?.external_reference ?? '');
  if (!/^\d+$/.test(ext)) return false;
  const p = e.payments.find((x) => x.id === Number(ext));
  if (!p || p.provider !== 'mercadopago' || String(m.id) !== String(p.providerRef)) return false;
  try {
    if (m.status === 'approved') {
      if (Math.round(Number(m.transaction_amount || 0) * 100) !== p.totalCents) { console.error(`[mercadopago] valor divergente no pagamento ${ext}: não baixado`); return false; }
      confirmarPagamento(e, p.id, String(m.id), true);
    } else if (m.status === 'rejected') definirStatus(e, p.id, 'rejected');
    else if (m.status === 'cancelled' || m.status === 'expired') definirStatus(e, p.id, 'cancelled');
    else return false;
    return true;
  } catch {
    return false; // já estava aprovado/encerrado
  }
}

const ultimaConsulta = new Map<number, number>();

/** Pergunta ao Mercado Pago como estão os PIX pendentes (funciona mesmo sem o aviso do webhook). */
async function conferirPendentes(e: Estado, soEste?: number, forcar = false) {
  if (ambiente().provedor !== 'mercadopago') return;
  const pendentes = e.payments.filter((p) => p.status === 'pending' && p.provider === 'mercadopago' && p.providerRef && (soEste == null || p.id === soEste))
    .sort((a, b) => b.id - a.id).slice(0, 5);
  let mudou = false;
  for (const p of pendentes) {
    if (!forcar && Date.now() - (ultimaConsulta.get(p.id) ?? 0) < 3000) continue;
    ultimaConsulta.set(p.id, Date.now());
    try { mudou = aplicarPagamentoMp(e, await mp('GET', `/v1/payments/${p.providerRef}`)) || mudou; } catch { /* tenta de novo na próxima consulta */ }
  }
  if (mudou) await salvar();
}

async function cancelarNoProvedor(p: Pagamento) {
  if (p.provider === 'mercadopago' && p.providerRef) await mp('PUT', `/v1/payments/${p.providerRef}`, { status: 'cancelled' });
}

function pixSimulado(total: number, validadeMin: number) {
  // QR/Copia e Cola de TESTE: parece um PIX, mas nenhum banco consegue pagá-lo.
  const valor = total.toFixed(2), txid = randomBytes(8).toString('hex').toUpperCase();
  const code = `00020126360014BR.GOV.BCB.PIX0114TESTE-SIMULADO520400005303986540${valor.length}${valor}5802BR5906CREDIX6009SAO PAULO62${String(txid.length + 4).padStart(2, '0')}05${String(txid.length).padStart(2, '0')}${txid}6304TEST`;
  const quando = new Date(Date.now() + validadeMin * 60_000), z = (n: number) => String(n).padStart(2, '0');
  const expira = `${quando.getFullYear()}-${z(quando.getMonth() + 1)}-${z(quando.getDate())} ${z(quando.getHours())}:${z(quando.getMinutes())}:${z(quando.getSeconds())}`;
  return { qr_code: code, qr_code_base64: null as string | null, expires_at: expira };
}

async function cobrarNoMp(id: number, total: number, qtde: number, usuario: Usuario) {
  const a = ambiente();
  let email = a.emailPagador || usuario.email || '';
  if (!email.includes('@')) email = 'comprador@example.com';
  const minutos = Math.max(30, a.validadePixMin); // o Mercado Pago exige no mínimo 30 min de validade no PIX
  const corpo: Record<string, unknown> = {
    transaction_amount: Math.round(total * 100) / 100,
    description: `Credix - pagamento #${id} (${qtde} pedido${qtde === 1 ? '' : 's'})`.slice(0, 200),
    payment_method_id: 'pix',
    external_reference: String(id), // liga o pagamento do MP ao nosso registro
    date_of_expiration: new Date(Date.now() + minutos * 60_000).toISOString().replace('Z', '+00:00'),
    payer: { email },
  };
  if (a.urlAviso.startsWith('https://')) corpo.notification_url = a.urlAviso;
  const res = await mp('POST', '/v1/payments', corpo, `credix-payment-${id}`);
  const td = res?.point_of_interaction?.transaction_data ?? {};
  if (!td.qr_code) throw new ApiError(502, 'O Mercado Pago não devolveu o QR Code do PIX.');
  const expira = new Date(res.date_of_expiration);
  const z = (n: number) => String(n).padStart(2, '0');
  const local = Number.isNaN(expira.getTime()) ? null
    : `${expira.getFullYear()}-${z(expira.getMonth() + 1)}-${z(expira.getDate())} ${z(expira.getHours())}:${z(expira.getMinutes())}:${z(expira.getSeconds())}`;
  return { ref: String(res.id), qr_code: String(td.qr_code), qr_code_base64: (td.qr_code_base64 as string) ?? null, expires_at: local };
}

// ---------------------------------------------------------------- loja
/** Pedidos do carrinho, na ordem em que foram adicionados. */
function pedidosDoCarrinho(e: Estado): Pedido[] {
  return [...e.cart].sort((a, b) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.orderId - b.orderId))
    .flatMap((c) => e.orders.filter((o) => o.id === c.orderId));
}
function carrinho(e: Estado) {
  const itens = pedidosDoCarrinho(e);
  return { items: itens.map(saidaPedido), total: itens.reduce((s, p) => s + p.totalCents, 0) / 100 };
}

export async function verCarrinho() { return carrinho(await dados()); }

export async function adicionarAoCarrinho(corpo: any) {
  const e = await dados();
  const adicionar = (ids: number[]) => ids.forEach((id) => { if (!e.cart.some((c) => c.orderId === id)) e.cart.push({ orderId: id, addedAt: agora() }); });
  if (Array.isArray(corpo?.orderIds)) { // vários de uma vez (ex.: "pagar a carteira inteira")
    const ids = corpo.orderIds;
    if (!ids.length || ids.length > 5000 || !ids.every((i: unknown) => Number.isInteger(i))) throw new ApiError(400, 'Pedidos inválidos.');
    const quais = new Set<number>(ids);
    adicionar(e.orders.filter((p) => !p.paid && quais.has(p.id)).map((p) => p.id));
  } else {
    const id = inteiro(corpo?.orderId);
    if (Number.isNaN(id)) throw new ApiError(400, 'Pedido inválido.');
    const pedido = e.orders.find((p) => p.id === id);
    if (!pedido) throw new ApiError(404, 'Pedido não encontrado.');
    if (pedido.paid) throw new ApiError(409, 'Este pedido já está pago.');
    adicionar([id]);
  }
  await salvar();
  return carrinho(e);
}

export async function esvaziarCarrinho() { const e = await dados(); e.cart = []; await salvar(); return carrinho(e); }
export async function tirarDoCarrinho(id: number) { const e = await dados(); e.cart = e.cart.filter((c) => c.orderId !== id); await salvar(); return carrinho(e); }

export async function finalizarCompra(usuario: Usuario) {
  const e = await dados();
  expirarVencidos(e);
  const a = ambiente();
  const pedidos = pedidosDoCarrinho(e);
  if (!pedidos.length) throw new ApiError(400, 'O carrinho está vazio.');
  const pagos = pedidos.filter((p) => p.paid);
  if (pagos.length) {
    e.cart = e.cart.filter((c) => !pagos.some((p) => p.id === c.orderId));
    await salvar();
    throw new ApiError(409, `${pagos.length} pedido(s) do carrinho já estavam pagos e foram removidos. Revise o carrinho.`);
  }
  if (a.provedor !== 'simulado' && a.provedor !== 'mercadopago') throw new ApiError(500, 'Provedor de pagamento inválido em CREDIX_PAYMENT_PROVIDER.');
  const ids = new Set(pedidos.map((p) => p.id));
  // Novas tentativas substituem pagamentos pendentes dos mesmos pedidos (evita cobrança duplicada); o PIX antigo não pode mais ser pago.
  const antigos = e.payments.filter((p) => p.status === 'pending' && p.items.some((i) => i.orderId != null && ids.has(i.orderId)));
  antigos.forEach((p) => { p.status = 'cancelled'; });
  const pagamento: Pagamento = {
    id: ++e.seq.payments, status: 'pending', totalCents: pedidos.reduce((s, p) => s + p.totalCents, 0), provider: a.provedor, providerRef: null,
    createdAt: agora(), paidAt: null, pixCode: null, pixQr: null, expiresAt: null, userEmail: usuario.email, username: usuario.nome,
    items: pedidos.map((p) => ({ orderId: p.id, name: p.name, amountCents: p.totalCents })),
  };
  e.payments.push(pagamento);
  await salvar();
  for (const antigo of antigos) { try { await cancelarNoProvedor(antigo); } catch { /* segue */ } }
  try {
    if (a.provedor === 'simulado') {
      const pix = pixSimulado(pagamento.totalCents / 100, a.validadePixMin);
      Object.assign(pagamento, { pixCode: pix.qr_code, pixQr: pix.qr_code_base64, expiresAt: pix.expires_at });
    } else {
      const r = await cobrarNoMp(pagamento.id, pagamento.totalCents / 100, pedidos.length, usuario);
      Object.assign(pagamento, { pixCode: r.qr_code, pixQr: r.qr_code_base64, expiresAt: r.expires_at, providerRef: r.ref });
    }
  } catch (erro) {
    pagamento.status = 'cancelled';
    await salvar();
    throw erro;
  }
  await salvar();
  return { payment: saidaPagamento(pagamento), checkout: { mode: 'pix', simulated: a.simulacao } };
}

export function configuracaoDaLoja() {
  const a = ambiente();
  return { provider: a.provedor, simulated: a.simulacao, pixTtlMin: a.validadePixMin };
}

export async function listarPagamentos(usuario: Usuario) {
  const e = await dados();
  await conferirPendentes(e);
  expirarVencidos(e);
  return e.payments.filter((p) => p.userEmail === usuario.email || p.userEmail == null).sort((a, b) => b.id - a.id).slice(0, 2000).map(saidaPagamento);
}

export async function verPagamento(id: number, usuario: Usuario) {
  const e = await dados();
  pagamentoDe(e, id, usuario);
  await conferirPendentes(e, id);
  expirarVencidos(e);
  return saidaPagamento(pagamentoDe(e, id));
}

export async function cancelarPagamento(id: number, usuario: Usuario) {
  const e = await dados();
  pagamentoDe(e, id, usuario);
  await conferirPendentes(e, id);
  const p = pagamentoDe(e, id);
  if (p.status === 'pending') {
    try { await cancelarNoProvedor(p); } catch (erro) {
      if (!(erro instanceof MpError)) throw erro;
      await conferirPendentes(e, id, true); // talvez já tenha sido pago
      if (pagamentoDe(e, id).status === 'approved') throw new ApiError(409, 'Este pagamento já foi aprovado e não pode ser cancelado.');
      throw erro;
    }
  }
  definirStatus(e, id, 'cancelled');
  await salvar();
  return saidaPagamento(p);
}

export async function simularPagamento(id: number, resultado: unknown, usuario: Usuario) {
  const e = await dados();
  pagamentoDe(e, id, usuario);
  if (!ambiente().simulacao) throw new ApiError(404, 'Rota não encontrada.'); // nunca existe em produção
  if (resultado === 'approved') confirmarPagamento(e, id);
  else if (resultado === 'rejected') definirStatus(e, id, 'rejected');
  else throw new ApiError(400, 'Resultado inválido.');
  await salvar();
  return saidaPagamento(pagamentoDe(e, id));
}

// ---------------------------------------------------------------- webhook (rota pública, chamada pelo Mercado Pago)
function assinaturaValida(cabecalhos: Record<string, unknown>, dataId: string): boolean {
  const { segredo } = ambiente();
  const partes = Object.fromEntries(String(cabecalhos['x-signature'] ?? '').split(',').map((p) => p.trim().split(/=(.*)/s).slice(0, 2)).filter((p) => p.length === 2));
  const ts = String(partes.ts ?? ''), v1 = String(partes.v1 ?? '');
  let manifesto = '';
  if (dataId) manifesto += `id:${dataId.toLowerCase()};`;
  if (cabecalhos['x-request-id']) manifesto += `request-id:${cabecalhos['x-request-id']};`;
  manifesto += `ts:${ts};`;
  const calculada = Buffer.from(createHmac('sha256', segredo).update(manifesto).digest('hex'));
  const recebida = Buffer.from(v1);
  return Boolean(ts && v1) && calculada.length === recebida.length && timingSafeEqual(calculada, recebida);
}

/** Nunca confiamos no corpo da notificação: só usamos o id do pagamento e consultamos o status direto na API deles com o nosso token. */
export async function receberAvisoMp(cabecalhos: Record<string, unknown>, corpo: any, consulta: Record<string, unknown>) {
  const a = ambiente();
  if (a.provedor !== 'mercadopago') throw new ApiError(404, 'Rota não encontrada.');
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const dataId = String(consulta['data.id'] ?? b.data?.id ?? '');
  const tipo = consulta.type ?? b.type ?? b.topic;
  if (a.segredo && !assinaturaValida(cabecalhos, dataId)) throw new ApiError(401, 'Assinatura inválida.');
  if (tipo !== 'payment' || !/^\d+$/.test(dataId)) return; // outros tipos de evento: só confirmamos o recebimento
  const e = await dados();
  try {
    if (aplicarPagamentoMp(e, await mp('GET', `/v1/payments/${dataId}`))) await salvar();
  } catch (erro) {
    if (erro instanceof MpError && erro.mpStatus === 404) return; // id inexistente (ex.: notificação de teste do painel)
    throw erro;
  }
}

// Credix: tipos e regras puras (formatação, totais das carteiras, leitura de planilha), usados pelas telas.

export interface Cliente { id: number; name: string; email: string; doc: string; phone: string; city: string; active: boolean; since: string }
export interface Carteira { id: number; name: string; createdAt: string }
export interface Pedido { id: number; name: string; clientId: number | null; walletId: number | null; launch: string; pay: string; total: number; net: number; paid: boolean; produced?: boolean }
export interface ItemPagamento { orderId: number | null; name: string; amount: number }
export type StatusPagamento = 'pending' | 'approved' | 'rejected' | 'cancelled';
export interface Pagamento {
  id: number; status: StatusPagamento; total: number; provider: string; createdAt: string; paidAt: string | null;
  pix: { code: string | null; qrBase64: string | null; expiresAt: string | null } | null; username: string | null; items: ItemPagamento[];
}
export interface Carrinho { items: Pedido[]; total: number }
export interface Configuracoes {
  name: string; role: string; email: string; phone: string; company: string; cnpj: string; financeEmail: string; companyCity: string;
  pageSize: number; confirmDelete: boolean; notifBell: boolean; notifUnpaid: boolean; notifClients: boolean; notifWeekly: boolean;
}

export const dinheiro = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');
export const dataBr = (iso: string) => iso.split('-').reverse().join('/');
export const carimbo = (t: string) => { const [d, h] = t.split(' '); return `${dataBr(d)} ${(h ?? '').slice(0, 5)}`; };
export const semAcento = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const hojeLocal = () => { const d = new Date(), z = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

/** Quanto da carteira já foi pago: 100% só quando todos os pedidos estão pagos. */
export function resumoDaCarteira(lista: Pedido[]) {
  const total = lista.reduce((s, o) => s + o.total, 0);
  const pago = lista.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);
  const abertos = lista.filter((o) => !o.paid);
  const quitada = lista.length > 0 && abertos.length === 0;
  let pct = 0;
  if (quitada) pct = 100;
  else if (lista.length) pct = Math.min(99, Math.floor(total > 0 ? (pago / total) * 100 : ((lista.length - abertos.length) / lista.length) * 100));
  return { count: lista.length, total, pago, abertos, emAberto: total - pago, quitada, pct };
}

export const ultimoDiaDoMes = (iso: string) => { const [a, m] = iso.slice(0, 7).split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };

/** Período padrão: do 1º dia do mês do pedido mais antigo ao último dia do mês do mais recente. */
export function periodoPadrao(pedidos: Pedido[]): [string, string] {
  const dias = pedidos.map((o) => o.launch).sort();
  const base = dias.length ? [dias[0], dias[dias.length - 1]] : [hojeLocal(), hojeLocal()];
  return [`${base[0].slice(0, 7)}-01`, ultimoDiaDoMes(base[1])];
}

/** Período imediatamente anterior, com a mesma duração. */
export function periodoAnterior(de: string, ate: string): [string, string] | null {
  const DIA = 864e5, f = Date.parse(de), t = Date.parse(ate);
  if (!de || !ate || Number.isNaN(f) || Number.isNaN(t) || t < f) return null;
  const dias = Math.round((t - f) / DIA) + 1, iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return [iso(f - dias * DIA), iso(f - DIA)];
}

export const noPeriodo = (lista: Pedido[], de: string, ate: string) => lista.filter((o) => (!de || o.launch >= de) && (!ate || o.launch <= ate));

// ---------------------------------------------------------------- planilha
export interface LinhaImportada { name: string; clientName: string; launch: string; pay: string; total: number; net: number; paid: boolean }

const z2 = (n: number) => String(n).padStart(2, '0');

export function lerData(v: unknown): string {
  if (v == null || v === '') return '';
  // O leitor de Excel entrega a data como meia-noite UTC; a data civil é a de UTC.
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${v.getUTCFullYear()}-${z2(v.getUTCMonth() + 1)}-${z2(v.getUTCDate())}`;
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${z2(Number(m[2]))}-${z2(Number(m[1]))}`;
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? `${m[1]}-${z2(Number(m[2]))}-${z2(Number(m[3]))}` : '';
}

export function lerNumero(v: unknown): number {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d,.-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s);
}

function lerPago(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  const s = semAcento(v).trim();
  if (!s) return false;
  if (/^(nao|n$|0|false|pendente|aberto)/.test(s)) return false;
  return /pago|paid|sim|^s$|1|true|quitado/.test(s);
}

function chaveDaColuna(cab: unknown): 'paid' | 'net' | 'total' | 'launch' | 'pay' | 'client' | 'name' | null {
  const s = semAcento(cab).trim();
  if (s.includes('status') || s === 'pago') return 'paid';
  if (s.includes('liquido')) return 'net';
  if (s.includes('total') || s.startsWith('valor')) return 'total';
  if (s.includes('lancamento') || s.includes('emissao') || s.includes('criacao')) return 'launch';
  if (s.includes('pagamento') || s.includes('vencimento')) return 'pay';
  if (s.includes('cliente')) return 'client';
  if (s.includes('carteira') || s.includes('pedido') || s.includes('nome')) return 'name';
  return null;
}

/** Linhas da planilha (a primeira é o cabeçalho) viram pedidos. Linha sem valor total é ignorada. */
export function pedidosDaPlanilha(linhas: unknown[][], hoje = hojeLocal()): { pedidos: LinhaImportada[]; ignoradas: number } {
  const [cab = [], ...corpo] = linhas;
  const colunas = new Map<string, number>();
  cab.forEach((c, i) => { const k = chaveDaColuna(c); if (k && !colunas.has(k)) colunas.set(k, i); });
  const pedidos: LinhaImportada[] = [];
  let ignoradas = 0;
  for (const linha of corpo) {
    if (!linha || linha.every((c) => c == null || c === '')) continue;
    const celula = (k: string) => (colunas.has(k) ? linha[colunas.get(k)!] : undefined);
    const total = lerNumero(celula('total'));
    if (Number.isNaN(total)) { ignoradas++; continue; }
    const launch = lerData(celula('launch')) || hoje;
    const net = lerNumero(celula('net'));
    pedidos.push({
      name: String(celula('name') ?? '').trim() || 'Pedido importado', clientName: String(celula('client') ?? '').trim(),
      launch, pay: lerData(celula('pay')) || launch, total, net: Number.isNaN(net) ? total : net, paid: lerPago(celula('paid')),
    });
  }
  return { pedidos, ignoradas };
}

/** CSV simples (separador ";" ou ","), com aspas. */
export function linhasDoCsv(texto: string): string[][] {
  const limpo = texto.replace(/^﻿/, '');
  const primeira = limpo.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [], campo = '', aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (aspas) {
      if (c === '"' && limpo[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && limpo[i + 1] === '\n') i++; linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** CSV que o Excel brasileiro abre direto (UTF-8 com BOM, separador ";", vírgula decimal nos valores). */
export function montarCsv(linhas: (string | number)[][]): string {
  const celula = (v: string | number) => {
    const t = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return `﻿${linhas.map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;
}

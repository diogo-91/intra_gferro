import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { TabType } from '../types';
import type { Carrinho, Carteira, Cliente, Configuracoes, Pagamento, Pedido } from './dados';
import { pedidosDaPlanilha, linhasDoCsv } from './dados';

// Dados e ações que as telas do Credix dividem (pedidos, clientes, carteiras, carrinho, pagamentos e configurações).

const BASE = '/api/dashboard/credix';

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(BASE + caminho, {
      method: metodo, credentials: 'include', cache: 'no-store',
      headers: corpo !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error('Sem conexão com o servidor.');
  }
  const json = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(json?.error || `Erro ${resposta.status}`);
  return json as T;
}
export const api = {
  get: <T,>(c: string) => chamar<T>('GET', c),
  post: <T,>(c: string, b: unknown = {}) => chamar<T>('POST', c, b),
  put: <T,>(c: string, b: unknown = {}) => chamar<T>('PUT', c, b),
  del: <T,>(c: string) => chamar<T>('DELETE', c),
};

export interface CredixCtx {
  pedidos: Pedido[]; clientes: Cliente[]; carteiras: Carteira[]; carrinho: Carrinho; pagamentos: Pagamento[]; config: Configuracoes | null;
  simulado: boolean; carregado: boolean; erro: string;
  nomeCarteira: (id: number | null) => string; nomeCliente: (id: number | null) => string;
  recarregarPedidos: () => Promise<void>; recarregarClientes: () => Promise<void>; recarregarCarteiras: () => Promise<void>;
  recarregarCarrinho: () => Promise<void>; recarregarPagamentos: () => Promise<void>; recarregarConfig: () => Promise<void>;
  recarregarTudo: () => Promise<void>;
  setCarrinho: (c: Carrinho) => void; setConfig: (c: Configuracoes) => void;
  aviso: (texto: string) => void; avisoAtual: string;
  /** Roda uma ação e mostra o erro num aviso, sem quebrar a tela. */
  tentar: <A extends unknown[]>(acao: (...a: A) => Promise<unknown>) => (...a: A) => Promise<void>;
  irPara: (aba: TabType) => void;
  filtroCliente: number | null; setFiltroCliente: (id: number | null) => void;
  carrinhoAberto: boolean; setCarrinhoAberto: (v: boolean) => void;
  pagamentoAberto: Pagamento | null; setPagamentoAberto: (p: Pagamento | null) => void;
  pedidoNovo: { carteira: number | null } | null; setPedidoNovo: (v: { carteira: number | null } | null) => void;
  pedidoParaMover: Pedido | null; setPedidoParaMover: (p: Pedido | null) => void;
  importarPlanilha: (arquivo: File, carteira: number | null) => Promise<void>;
  abaPagamentos: boolean; setAbaPagamentos: (v: boolean) => void;
}

const Ctx = createContext<CredixCtx | null>(null);
export const useCredix = () => { const c = useContext(Ctx); if (!c) throw new Error('useCredix fora do CredixProvider'); return c; };

export const CredixProvider: React.FC<{ irPara: (aba: TabType) => void; children: React.ReactNode }> = ({ irPara, children }) => {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [carrinho, setCarrinho] = useState<Carrinho>({ items: [], total: 0 });
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [config, setConfig] = useState<Configuracoes | null>(null);
  const [simulado, setSimulado] = useState(true);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState('');
  const [avisoAtual, setAviso] = useState('');
  const [filtroCliente, setFiltroCliente] = useState<number | null>(null);
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const [pagamentoAberto, setPagamentoAberto] = useState<Pagamento | null>(null);
  const [pedidoNovo, setPedidoNovo] = useState<{ carteira: number | null } | null>(null);
  const [pedidoParaMover, setPedidoParaMover] = useState<Pedido | null>(null);
  const [abaPagamentos, setAbaPagamentos] = useState(false);
  const temporizador = useRef<number>(0);

  const aviso = useCallback((texto: string) => {
    setAviso(texto);
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setAviso(''), 3200);
  }, []);
  const tentar = useCallback(<A extends unknown[]>(acao: (...a: A) => Promise<unknown>) => async (...a: A) => {
    try { await acao(...a); } catch (e: any) { aviso(e?.message || 'Erro inesperado'); }
  }, [aviso]);

  const recarregarPedidos = useCallback(async () => setPedidos(await api.get<Pedido[]>('/orders')), []);
  const recarregarClientes = useCallback(async () => setClientes(await api.get<Cliente[]>('/clients')), []);
  const recarregarCarteiras = useCallback(async () => setCarteiras(await api.get<Carteira[]>('/wallets')), []);
  const recarregarCarrinho = useCallback(async () => setCarrinho(await api.get<Carrinho>('/cart')), []);
  const recarregarPagamentos = useCallback(async () => setPagamentos(await api.get<Pagamento[]>('/payments')), []);
  const recarregarConfig = useCallback(async () => setConfig(await api.get<Configuracoes>('/settings')), []);
  const recarregarTudo = useCallback(async () => { await Promise.all([recarregarPedidos(), recarregarCarrinho(), recarregarPagamentos()]); }, [recarregarPedidos, recarregarCarrinho, recarregarPagamentos]);

  useEffect(() => {
    let vivo = true;
    Promise.all([recarregarPedidos(), recarregarClientes(), recarregarCarteiras(), recarregarCarrinho(), recarregarConfig(), api.get<{ simulated: boolean }>('/store/config').then((c) => vivo && setSimulado(c.simulated))])
      .then(() => vivo && setCarregado(true))
      .catch((e) => vivo && setErro(e?.message || 'Não foi possível carregar o Credix.'));
    return () => { vivo = false; };
  }, [recarregarPedidos, recarregarClientes, recarregarCarteiras, recarregarCarrinho, recarregarConfig]);

  const nomeCarteira = useCallback((id: number | null) => carteiras.find((w) => w.id === id)?.name ?? '', [carteiras]);
  const nomeCliente = useCallback((id: number | null) => clientes.find((c) => c.id === id)?.name ?? '', [clientes]);

  const importarPlanilha = useCallback(async (arquivo: File, carteira: number | null) => {
    const csv = /\.csv$/i.test(arquivo.name);
    let linhas: unknown[][];
    if (csv) linhas = linhasDoCsv(await arquivo.text());
    else if (/\.xlsx$/i.test(arquivo.name)) linhas = (await (await import('read-excel-file/browser')).readSheet(arquivo)) as unknown[][];
    else throw new Error('Use uma planilha .xlsx ou .csv.');
    const { pedidos: lidos, ignoradas } = pedidosDaPlanilha(linhas);
    if (!lidos.length) throw new Error('Nenhum pedido válido encontrado na planilha.');
    // Vincula (ou cria) os clientes citados na planilha.
    const ids = new Map<string, number>();
    for (const nome of new Set(lidos.map((l) => l.clientName).filter(Boolean))) ids.set(nome, (await api.post<Cliente>('/clients/find-or-create', { name: nome })).id);
    await api.post('/orders', lidos.map(({ clientName, ...resto }) => ({ ...resto, walletId: carteira, clientId: clientName ? ids.get(clientName) ?? null : null })));
    await Promise.all([recarregarPedidos(), recarregarClientes()]);
    aviso(`${lidos.length} pedido${lidos.length > 1 ? 's' : ''} importado${lidos.length > 1 ? 's' : ''}${ignoradas ? ` (${ignoradas} linha${ignoradas > 1 ? 's' : ''} ignorada${ignoradas > 1 ? 's' : ''})` : ''}`);
  }, [aviso, recarregarPedidos, recarregarClientes]);

  const valor = useMemo<CredixCtx>(() => ({
    pedidos, clientes, carteiras, carrinho, pagamentos, config, simulado, carregado, erro, nomeCarteira, nomeCliente,
    recarregarPedidos, recarregarClientes, recarregarCarteiras, recarregarCarrinho, recarregarPagamentos, recarregarConfig, recarregarTudo,
    setCarrinho, setConfig, aviso, avisoAtual, tentar, irPara, filtroCliente, setFiltroCliente, carrinhoAberto, setCarrinhoAberto,
    pagamentoAberto, setPagamentoAberto, pedidoNovo, setPedidoNovo, pedidoParaMover, setPedidoParaMover, importarPlanilha, abaPagamentos, setAbaPagamentos,
  }), [pedidos, clientes, carteiras, carrinho, pagamentos, config, simulado, carregado, erro, nomeCarteira, nomeCliente, recarregarPedidos, recarregarClientes,
    recarregarCarteiras, recarregarCarrinho, recarregarPagamentos, recarregarConfig, recarregarTudo, aviso, avisoAtual, tentar, irPara, filtroCliente,
    carrinhoAberto, pagamentoAberto, pedidoNovo, pedidoParaMover, importarPlanilha, abaPagamentos]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
};

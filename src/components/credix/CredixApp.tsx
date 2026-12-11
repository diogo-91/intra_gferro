import React, { useEffect, useRef, useState } from 'react';
import { Bell, Loader2, ShoppingCart } from 'lucide-react';
import type { TabType } from '../../types';
import { CredixProvider, useCredix } from '../../credix/CredixContext';
import { dataBr, dinheiro, hojeLocal } from '../../credix/dados';
import { CredixCarteiras } from './CredixCarteiras';
import { CredixClientes } from './CredixClientes';
import { CredixConfiguracoes } from './CredixConfiguracoes';
import { CarrinhoGaveta, CredixLoja, PixModal } from './CredixLoja';
import { CredixPedidos } from './CredixPedidos';
import { CredixRelatorios } from './CredixRelatorios';
import { MoverPedidoModal, NovoPedidoModal } from './Modais';

// Dashboard > Credix: carteiras de pedidos, clientes, loja com PIX, relatórios e configurações. As telas dividem os mesmos dados.

const Barra: React.FC = () => {
  const c = useCredix();
  const [sino, setSino] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sino) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setSino(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [sino]);
  const hoje = hojeLocal();
  const vencidos = c.pedidos.filter((o) => !o.paid && o.pay < hoje).sort((a, b) => (a.pay < b.pay ? -1 : 1));
  const n = c.carrinho.items.length;
  return (
    <div className="flex items-center justify-end gap-2">
      <div ref={caixa} className="relative">
        <button type="button" onClick={() => setSino((s) => !s)} aria-label={`Notificações: ${vencidos.length} pedido(s) vencido(s)`} aria-expanded={sino} className="relative rounded-xl bg-white p-2.5 ring-1 ring-black/[0.06] hover:bg-[#f3f2ef]">
          <Bell className="h-4 w-4" aria-hidden="true" />
          {vencidos.length > 0 && c.config?.notifBell && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold text-white">{vencidos.length > 99 ? '99+' : vencidos.length}</span>}
        </button>
        {sino && (
          <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-black/10">
            <p className="mb-2 flex justify-between text-xs font-bold">Pedidos vencidos <span className="text-[#66635d]">{vencidos.length}</span></p>
            {vencidos.length ? (
              <>
                <div className="max-h-72 space-y-1 overflow-y-auto">
                  {vencidos.slice(0, 20).map((o) => (
                    <div key={o.id} className="flex items-center gap-2 rounded-lg bg-[#f3f2ef] px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1"><b className="block truncate">{o.name} #{o.id}</b><small className="text-[#66635d]">Venceu em {dataBr(o.pay)}{c.nomeCarteira(o.walletId) ? ` · ${c.nomeCarteira(o.walletId)}` : ''}</small></div>
                      <b className="tabular-nums">{dinheiro(o.total)}</b>
                    </div>
                  ))}
                </div>
                <button type="button" className="mt-2 w-full rounded-lg bg-yellow-400 py-2 text-xs font-bold" onClick={() => { setSino(false); c.irPara('credix-loja'); }}>Pagar na Loja</button>
              </>
            ) : <p className="py-4 text-center text-xs text-[#66635d]">Tudo em dia. Nenhum pedido vencido.</p>}
          </div>
        )}
      </div>
      <button type="button" onClick={() => c.setCarrinhoAberto(true)} className="relative inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-bold ring-1 ring-black/[0.06] hover:bg-[#f3f2ef]">
        <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Carrinho
        {n > 0 && <span className="rounded-full bg-yellow-400 px-1.5 text-[10px]">{n}</span>}
      </button>
    </div>
  );
};

const Conteudo: React.FC<{ aba: TabType }> = ({ aba }) => {
  const c = useCredix();
  if (c.erro) return <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-800">{c.erro}</p>;
  if (!c.carregado) return <p className="flex items-center justify-center gap-2 p-16 text-xs text-[#66635d]"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Carregando o Credix…</p>;
  return (
    <>
      <Barra />
      {/* `key` reinicia os filtros de cada tela quando a pessoa troca de aba. */}
      {(aba === 'dashboard-credix' || aba === 'credix-pedidos') && <CredixPedidos key="pedidos" />}
      {aba === 'credix-loja' && <CredixLoja key="loja" />}
      {aba === 'credix-carteiras' && <CredixCarteiras key="carteiras" />}
      {aba === 'credix-clientes' && <CredixClientes key="clientes" />}
      {aba === 'credix-relatorios' && <CredixRelatorios key="relatorios" />}
      {aba === 'credix-configuracoes' && <CredixConfiguracoes key="configuracoes" />}
      {c.carrinhoAberto && <CarrinhoGaveta />}
      {c.pagamentoAberto && <PixModal key={c.pagamentoAberto.id} />}
      {c.pedidoNovo && <NovoPedidoModal />}
      {c.pedidoParaMover && <MoverPedidoModal />}
      {c.avisoAtual && <div role="status" className="fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-xl bg-[#141414] px-4 py-2.5 text-xs font-bold text-white shadow-xl">{c.avisoAtual}</div>}
    </>
  );
};

export const CredixApp: React.FC<{ aba: TabType; irPara: (aba: TabType) => void }> = ({ aba, irPara }) => (
  <CredixProvider irPara={irPara}>
    <div className="space-y-4"><Conteudo aba={aba} /></div>
  </CredixProvider>
);

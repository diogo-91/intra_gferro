import React, { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { api, useCredix } from '../../credix/CredixContext';
import { dinheiro, hojeLocal, montarCsv } from '../../credix/dados';
import { botao, campo, Modal, rotulo } from './ui';

// Janelas compartilhadas entre as telas do Credix: novo pedido (um a um ou por planilha) e mover pedido de carteira.

export function baixarArquivo(nome: string, conteudo: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const NovoPedidoModal: React.FC = () => {
  const c = useCredix();
  const alvo = c.pedidoNovo!;
  const [carteira, setCarteira] = useState(alvo.carteira != null ? String(alvo.carteira) : '');
  const [enviando, setEnviando] = useState(false);
  const [sobre, setSobre] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const fechar = () => c.setPedidoNovo(null);
  const [f, setF] = useState({ name: '', clientId: c.filtroCliente != null ? String(c.filtroCliente) : '', launch: hojeLocal(), pay: hojeLocal(), total: '', net: '', paid: '0' });
  const muda = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((a) => ({ ...a, [k]: e.target.value }));

  const salvar = c.tentar(async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    try {
      await api.post('/orders', [{
        name: f.name.trim(), clientId: f.clientId ? Number(f.clientId) : null, walletId: carteira ? Number(carteira) : null,
        launch: f.launch, pay: f.pay, total: Number(f.total), net: Number(f.net), paid: f.paid === '1',
      }]);
      await c.recarregarPedidos();
      c.aviso('Pedido criado com sucesso');
      fechar();
    } finally { setEnviando(false); }
  });

  const importar = c.tentar(async (file: File | undefined) => {
    if (!file) return;
    setEnviando(true);
    try { await c.importarPlanilha(file, carteira ? Number(carteira) : null); fechar(); } finally { setEnviando(false); if (arquivo.current) arquivo.current.value = ''; }
  });

  const modelo = () => baixarArquivo('modelo-pedidos.csv', montarCsv([
    ['Pedido', 'Cliente', 'Data de Lançamento', 'Data de Pagamento', 'Valor total do pedido', 'Valor líquido', 'Status de pagamento'],
    ['Pedido 001', 'Mariana Alves Costa', '20/04/2025', '25/04/2025', 1500, 1425, 'Pago'],
    ['Pedido 002', 'Tech Solutions Ltda', '21/04/2025', '26/04/2025', 820.5, 779.48, 'Não pago'],
  ]));

  return (
    <Modal titulo="Novo pedido" aoFechar={fechar} largura="max-w-xl">
      <label className={`${rotulo} mb-3`}>Carteira
        <select value={carteira} onChange={(e) => setCarteira(e.target.value)} className={campo}>
          <option value="">— Sem carteira —</option>
          {c.carteiras.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>

      <div
        onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); void importar(e.dataTransfer.files[0]); }}
        className={`mb-4 rounded-xl border-2 border-dashed p-4 text-center text-xs ${sobre ? 'border-yellow-500 bg-yellow-50' : 'border-black/15'}`}>
        <Upload className="mx-auto mb-1 h-5 w-5 text-[#66635d]" aria-hidden="true" />
        <p className="font-bold">Subir vários pedidos de uma vez</p>
        <p className="text-[#66635d]">Planilha .xlsx ou .csv com Pedido, Cliente, datas, valores e status.</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button type="button" className={botao.escuro} disabled={enviando} onClick={() => arquivo.current?.click()}>Escolher arquivo</button>
          <button type="button" className={botao.suave} onClick={modelo}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Baixar modelo</button>
        </div>
        <input ref={arquivo} type="file" accept=".xlsx,.csv" hidden onChange={(e) => void importar(e.target.files?.[0])} />
      </div>

      <form onSubmit={(e) => void salvar(e)} className="grid gap-3 sm:grid-cols-2">
        <label className={`${rotulo} sm:col-span-2`}>Pedido<input required value={f.name} onChange={muda('name')} className={campo} placeholder="Nome do pedido" /></label>
        <label className={rotulo}>Cliente
          <select value={f.clientId} onChange={muda('clientId')} className={campo}>
            <option value="">— Sem cliente —</option>
            {c.clientes.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
          </select>
        </label>
        <label className={rotulo}>Status
          <select value={f.paid} onChange={muda('paid')} className={campo}><option value="0">Não pago</option><option value="1">Pago</option></select>
        </label>
        <label className={rotulo}>Data de lançamento<input required type="date" value={f.launch} onChange={muda('launch')} className={campo} /></label>
        <label className={rotulo}>Data de pagamento<input required type="date" value={f.pay} onChange={muda('pay')} className={campo} /></label>
        <label className={rotulo}>Valor total (R$)<input required type="number" min="0" step="0.01" value={f.total} onChange={muda('total')} className={campo} /></label>
        <label className={rotulo}>Valor líquido (R$)<input required type="number" min="0" step="0.01" value={f.net} onChange={muda('net')} className={campo} /></label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className={botao.suave} onClick={fechar}>Cancelar</button>
          <button type="submit" className={botao.primario} disabled={enviando}>Criar pedido</button>
        </div>
      </form>
    </Modal>
  );
};

export const MoverPedidoModal: React.FC = () => {
  const c = useCredix();
  const pedido = c.pedidoParaMover!;
  const [destino, setDestino] = useState('');
  const atual = c.carteiras.find((w) => w.id === pedido.walletId);
  const opcoes = c.carteiras.filter((w) => w.id !== pedido.walletId);
  const fechar = () => c.setPedidoParaMover(null);
  const mover = c.tentar(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destino) return;
    const alvo = destino === 'none' ? null : Number(destino);
    await api.put(`/orders/${pedido.id}`, { walletId: alvo });
    await c.recarregarPedidos();
    c.aviso(`${pedido.name} #${pedido.id} movido para ${alvo === null ? 'sem carteira' : `"${c.nomeCarteira(alvo)}"`}`);
    fechar();
  });
  return (
    <Modal titulo="Mover para outra carteira" aoFechar={fechar} largura="max-w-md">
      <div className="mb-3 rounded-xl bg-[#f3f2ef] p-3 text-xs">
        <p className="font-bold">{pedido.name} <span className="font-normal text-[#66635d]">#{pedido.id}</span></p>
        <p>{dinheiro(pedido.total)} · {pedido.paid ? 'pago' : 'em aberto'}</p>
        <p>Carteira atual: <b>{atual?.name ?? 'sem carteira'}</b></p>
      </div>
      {!opcoes.length && !atual ? (
        <p className="text-xs text-[#66635d]">Crie uma carteira primeiro na tela Carteiras.</p>
      ) : (
        <form onSubmit={(e) => void mover(e)} className="space-y-3">
          <label className={rotulo}>Mover para
            <select required value={destino} onChange={(e) => setDestino(e.target.value)} className={campo}>
              <option value="">Selecione a carteira…</option>
              {atual && <option value="none">Sem carteira</option>}
              {opcoes.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={botao.suave} onClick={fechar}>Cancelar</button>
            <button type="submit" className={botao.primario} disabled={!destino}>Mover</button>
          </div>
        </form>
      )}
    </Modal>
  );
};

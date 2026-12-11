import React, { useMemo, useState } from 'react';
import { Banknote, CircleDollarSign, FileSpreadsheet, Plus, ShoppingBag, XCircle } from 'lucide-react';
import { api, useCredix } from '../../credix/CredixContext';
import { dataBr, dinheiro, noPeriodo, periodoAnterior, periodoPadrao, semAcento, type Pedido } from '../../credix/dados';
import { botao, campo, Cartao, Indicador, MenuDeAcoes, Paginacao, PilulaPago, Titulo } from './ui';

// Credix > Pedidos: lista dos pedidos com resumo do período, busca e ações por linha.

const resumo = (lista: Pedido[]) => ({
  qtde: lista.length, total: lista.reduce((s, o) => s + o.total, 0), liquido: lista.reduce((s, o) => s + o.net, 0), naoPagos: lista.filter((o) => !o.paid).length,
});

const Variacao: React.FC<{ atual: number; anterior: number | null; piorSeSobe?: boolean }> = ({ atual, anterior, piorSeSobe }) => {
  if (anterior == null || !anterior) return <span className="text-[11px] text-[#9a978f]">Sem comparativo</span>;
  const d = Math.round(((atual - anterior) / anterior) * 100);
  const ruim = d !== 0 && (piorSeSobe ? d > 0 : d < 0);
  return <span className={`text-[11px] font-bold ${d === 0 ? 'text-[#66635d]' : ruim ? 'text-red-600' : 'text-emerald-600'}`}>{d > 0 ? '+' : ''}{d}% <span className="font-normal text-[#9a978f]">vs. período anterior</span></span>;
};

export const CredixPedidos: React.FC = () => {
  const c = useCredix();
  const [padrao] = useState(() => periodoPadrao(c.pedidos)); // a tela só abre depois de carregar os pedidos
  const [de, setDe] = useState(padrao[0]);
  const [ate, setAte] = useState(padrao[1]);
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const porPagina = c.config?.pageSize ?? 10;

  // Pedido novo fora do período mostrado: amplia o período para que ele apareça.
  const [ultimoTotal, setUltimoTotal] = useState(c.pedidos.length);
  if (c.pedidos.length !== ultimoTotal) {
    setUltimoTotal(c.pedidos.length);
    const dias = c.pedidos.map((o) => o.launch).sort();
    if (dias.length) { if (de && dias[0] < de) setDe(dias[0]); if (ate && dias[dias.length - 1] > ate) setAte(dias[dias.length - 1]); }
  }

  const doPeriodo = useMemo(() => noPeriodo(c.pedidos, de, ate), [c.pedidos, de, ate]);
  const atual = resumo(doPeriodo);
  const anteriorPeriodo = periodoAnterior(de, ate);
  const anterior = anteriorPeriodo ? resumo(noPeriodo(c.pedidos, anteriorPeriodo[0], anteriorPeriodo[1])) : null;

  const lista = useMemo(() => {
    const q = semAcento(busca).trim();
    return doPeriodo.filter((o) => {
      if (c.filtroCliente != null && o.clientId !== c.filtroCliente) return false;
      if (!q) return true;
      return semAcento([o.name, o.id, c.nomeCliente(o.clientId), c.nomeCarteira(o.walletId), dataBr(o.launch), dataBr(o.pay), dinheiro(o.total), dinheiro(o.net), o.total.toFixed(2).replace('.', ','), o.paid ? 'pago' : 'não pago'].join(' ')).includes(q);
    });
  }, [doPeriodo, busca, c.filtroCliente, c.nomeCliente, c.nomeCarteira]);
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const paginaAtual = Math.min(pagina, paginas);
  const fatia = lista.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  const alternarPago = c.tentar(async (o: Pedido) => {
    await api.put(`/orders/${o.id}`, { paid: !o.paid });
    await c.recarregarPedidos();
    c.aviso(!o.paid ? 'Pedido marcado como pago' : 'Pedido marcado como não pago');
  });
  const excluir = c.tentar(async (o: Pedido) => {
    if (c.config?.confirmDelete && !window.confirm('Excluir este pedido? Essa ação não pode ser desfeita.')) return;
    await api.del(`/orders/${o.id}`);
    await Promise.all([c.recarregarPedidos(), c.recarregarCarrinho()]);
    c.aviso('Pedido excluído');
  });

  const vazio = c.pedidos.length === 0;
  const hoje = new Date().toISOString().slice(0, 10);
  const primeiroNome = (c.config?.name ?? '').trim().split(/\s+/)[0];
  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

  return (
    <div className="space-y-4">
      <Titulo titulo="Pedidos" descricao={`${saudacao}${primeiroNome ? `, ${primeiroNome}` : ''}. Aqui está o resumo das suas vendas.`}
        acoes={<>
          <button type="button" className={botao.suave} onClick={() => c.irPara('credix-carteiras')}>Ver carteiras</button>
          <button type="button" className={botao.primario} onClick={() => c.setPedidoNovo({ carteira: null })}><Plus className="h-4 w-4" aria-hidden="true" /> Novo pedido</button>
        </>} />

      {vazio ? (
        <Cartao className="p-6">
          <span className="text-[11px] font-bold uppercase tracking-wide text-yellow-600">Primeiros passos</span>
          <h2 className="mt-1 text-lg font-bold">Vamos começar sua operação</h2>
          <p className="text-xs text-[#66635d]">Organize os pedidos em carteiras e receba por Pix, com baixa automática.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              { n: 1, t: 'Crie uma carteira', d: 'Agrupe os pedidos por cliente, mês ou equipe. Quando tudo estiver pago, ela fica verde.', b: c.carteiras.length ? 'Ver carteiras' : 'Criar carteira', f: () => c.irPara('credix-carteiras') },
              { n: 2, t: 'Adicione os pedidos', d: 'Suba uma planilha com vários pedidos de uma vez ou cadastre um a um.', b: 'Adicionar pedidos', f: () => c.setPedidoNovo({ carteira: null }) },
            ].map((p) => (
              <div key={p.n} className="rounded-xl bg-[#f3f2ef] p-4">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#141414] text-[11px] font-bold text-white">{p.n}</span>
                <h3 className="mt-2 text-sm font-bold">{p.t}</h3>
                <p className="mt-1 text-xs text-[#66635d]">{p.d}</p>
                <button type="button" onClick={p.f} className={`${botao.escuro} mt-3`}>{p.b}</button>
              </div>
            ))}
            <div className="rounded-xl bg-[#f3f2ef] p-4 opacity-70">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#141414] text-[11px] font-bold text-white">3</span>
              <h3 className="mt-2 text-sm font-bold">Receba via Pix</h3>
              <p className="mt-1 text-xs text-[#66635d]">Coloque os pedidos no carrinho e pague todos com um único QR Code.</p>
            </div>
          </div>
        </Cartao>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Indicador rotulo="Total de pedidos" valor={atual.qtde} tom="azul" icone={<ShoppingBag className="h-5 w-5" />} legenda={<Variacao atual={atual.qtde} anterior={anterior?.qtde ?? null} />} />
          <Indicador rotulo="Valor total" valor={dinheiro(atual.total)} tom="verde" icone={<CircleDollarSign className="h-5 w-5" />} legenda={<Variacao atual={atual.total} anterior={anterior?.total ?? null} />} />
          <Indicador rotulo="Valor líquido" valor={dinheiro(atual.liquido)} tom="roxo" icone={<Banknote className="h-5 w-5" />} legenda={<Variacao atual={atual.liquido} anterior={anterior?.liquido ?? null} />} />
          <Indicador rotulo="Pedidos não pagos" valor={atual.naoPagos} tom="vermelho" icone={<XCircle className="h-5 w-5" />} legenda={<Variacao atual={atual.naoPagos} anterior={anterior?.naoPagos ?? null} piorSeSobe />} />
        </div>
      )}

      <Cartao>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[200px] flex-1 text-[11px] font-bold text-[#66635d]">Buscar
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Pedido, cliente, carteira, valor…" className={campo} />
          </label>
          <label className="text-[11px] font-bold text-[#66635d]">De<input type="date" value={de} onChange={(e) => { setDe(e.target.value); setPagina(1); }} className={campo} /></label>
          <label className="text-[11px] font-bold text-[#66635d]">Até<input type="date" value={ate} onChange={(e) => { setAte(e.target.value); setPagina(1); }} className={campo} /></label>
          <button type="button" className={botao.suave} onClick={() => { setDe(''); setAte(''); setPagina(1); }}>Todo o período</button>
        </div>
        {c.filtroCliente != null && (
          <p className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-yellow-50 px-3 py-2 text-xs font-semibold">
            Pedidos de {c.nomeCliente(c.filtroCliente) || 'cliente'}
            <button type="button" onClick={() => { c.setFiltroCliente(null); setPagina(1); }} className="ml-auto underline">Limpar filtro</button>
          </p>
        )}
        {lista.length === 0 ? (
          <div className="px-4 pb-6 pt-2 text-center text-xs text-[#66635d]">
            <FileSpreadsheet className="mx-auto mb-2 h-6 w-6 text-[#9a978f]" aria-hidden="true" />
            {busca.trim() || c.filtroCliente != null ? 'Nada encontrado. Tente outro nome, número ou valor.' : 'Nenhum pedido neste período. Mude as datas ou veja todo o período.'}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-[#141414] text-left text-white">
                  <tr>{['Carteira', 'Cliente', 'Lançamento', 'Pagamento', 'Valor total', 'Valor líquido', 'Status', ''].map((t, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-bold">{t}</th>)}</tr>
                </thead>
                <tbody>
                  {fatia.map((o) => (
                    <tr key={o.id} className="border-t border-black/[0.06]">
                      <td className="px-3 py-2.5 font-semibold" title={o.name}>{c.nomeCarteira(o.walletId) || o.name}</td>
                      <td className="px-3 py-2.5">{c.nomeCliente(o.clientId) || <span className="text-[#9a978f]">—</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{dataBr(o.launch)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{dataBr(o.pay)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{dinheiro(o.total)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{dinheiro(o.net)}</td>
                      <td className="px-3 py-2.5"><PilulaPago pago={o.paid} vencido={!o.paid && o.pay < hoje} /></td>
                      <td className="px-3 py-2.5 text-right">
                        <MenuDeAcoes rotulo={`Ações do pedido ${o.name}`} itens={[
                          { nome: o.paid ? 'Marcar como não pago' : 'Marcar como pago', aoClicar: () => void alternarPago(o) },
                          { nome: 'Mover para carteira…', aoClicar: () => c.setPedidoParaMover(o) },
                          { nome: 'Excluir pedido', perigo: true, aoClicar: () => void excluir(o) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginacao pagina={paginaAtual} paginas={paginas} total={lista.length} porPagina={porPagina} aoMudar={setPagina} />
          </>
        )}
      </Cartao>
    </div>
  );
};

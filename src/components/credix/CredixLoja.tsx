import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Copy, Download, ShoppingCart, Trash2, X, XCircle } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { api, useCredix } from '../../credix/CredixContext';
import { carimbo, dataBr, dinheiro, hojeLocal, montarCsv, plural, semAcento, type Pagamento, type Pedido } from '../../credix/dados';
import { baixarArquivo } from './Modais';
import { botao, campo, Cartao, Indicador, Modal, PilulaPago, PilulaPagamento, STATUS_PAGAMENTO, Titulo } from './ui';

// Credix > Loja: vitrine de pedidos para pagar, carrinho, pagamento por PIX e histórico de pagamentos.

const nomeDoProvedor = (p: string) => (p === 'mercadopago' ? 'PIX • Mercado Pago' : 'PIX • teste (simulado)');
const hojeIso = hojeLocal;

// ---------------------------------------------------------------- QR Code
const QrDoPix: React.FC<{ pagamento: Pagamento }> = ({ pagamento }) => {
  const { pix } = pagamento;
  const svg = useMemo(() => {
    if (!pix?.code || pix.qrBase64) return '';
    try { const q = qrcode(0, 'M'); q.addData(pix.code); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { return ''; }
  }, [pix?.code, pix?.qrBase64]);
  if (pix?.qrBase64) return <img src={`data:image/png;base64,${pix.qrBase64}`} alt="QR Code PIX" className="h-full w-full" />;
  if (svg) return <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" role="img" aria-label="QR Code PIX" dangerouslySetInnerHTML={{ __html: svg }} />;
  return <span className="p-2 text-center text-[11px] text-[#66635d]">QR Code indisponível. Use o código ao lado.</span>;
};

// ---------------------------------------------------------------- janela do PIX
export const PixModal: React.FC = () => {
  const c = useCredix();
  const inicial = c.pagamentoAberto!;
  const [p, setP] = useState<Pagamento>(inicial);
  const [restante, setRestante] = useState('--:--');
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const atual = useRef(p);
  atual.current = p;

  const fechar = useCallback(() => { c.setPagamentoAberto(null); void c.recarregarPagamentos().catch(() => undefined); }, [c]);

  // O servidor confere com o Mercado Pago: é assim que o pagamento aprovado no banco aparece aqui.
  useEffect(() => {
    const consultar = async () => {
      const agora = atual.current;
      const novo = await api.get<Pagamento>(`/payments/${agora.id}`).catch(() => null);
      if (!novo || novo.status === agora.status) return;
      setP(novo);
      if (novo.status === 'approved') { c.setAbaPagamentos(false); await c.recarregarTudo(); } else await c.recarregarPagamentos();
    };
    void consultar();
    const sondagem = setInterval(() => { if (atual.current.status === 'pending') void consultar(); }, 3000);
    return () => clearInterval(sondagem);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tic = () => {
      const expira = atual.current.pix?.expiresAt;
      if (atual.current.status !== 'pending' || !expira) return;
      const ms = new Date(expira.replace(' ', 'T')).getTime() - Date.now();
      if (ms <= 0) { setRestante('00:00'); return; }
      const s = Math.ceil(ms / 1000);
      setRestante(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
    };
    tic();
    const t = setInterval(tic, 1000);
    return () => clearInterval(t);
  }, []);

  const copiar = async () => {
    try { await navigator.clipboard.writeText(p.pix?.code ?? ''); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { c.aviso('Não foi possível copiar. Selecione o código e copie.'); }
  };
  const cancelar = c.tentar(async () => {
    if (!window.confirm('Cancelar este pagamento? Seus pedidos continuam no carrinho.')) return;
    await api.post(`/payments/${p.id}/cancel`);
    fechar();
    c.aviso('Pagamento cancelado');
  });
  const simular = c.tentar(async (resultado: 'approved' | 'rejected') => {
    setOcupado(true);
    try {
      setP(await api.post<Pagamento>(`/payments/${p.id}/simulate`, { result: resultado }));
      if (resultado === 'approved') await c.recarregarTudo(); else await c.recarregarPagamentos();
    } finally { setOcupado(false); }
  });
  const novoPix = c.tentar(async () => { fechar(); await iniciarPagamento(c); });
  const concluir = () => { fechar(); c.setAbaPagamentos(false); };

  const expirado = p.status === 'cancelled' && p.pix?.expiresAt && new Date(p.pix.expiresAt.replace(' ', 'T')).getTime() <= Date.now();
  const itens = (
    <details className="rounded-xl bg-[#f3f2ef] px-3 py-2 text-xs">
      <summary className="cursor-pointer font-bold">{plural(p.items.length, 'pedido', 'pedidos')} neste pagamento</summary>
      <ul className="mt-2 space-y-1">{p.items.map((i, k) => <li key={k} className="flex justify-between gap-3"><span>{i.name}{i.orderId ? <small className="text-[#9a978f]"> #{i.orderId}</small> : null}</span><b className="tabular-nums">{dinheiro(i.amount)}</b></li>)}</ul>
    </details>
  );

  return (
    <Modal titulo={`Pagamento #${p.id}`} aoFechar={fechar} largura="max-w-xl">
      {p.status === 'approved' && (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" aria-hidden="true" />
          <div><h3 className="text-lg font-bold">Pagamento confirmado!</h3><p className="text-xs text-[#66635d]">{plural(p.items.length, 'pedido foi marcado', 'pedidos foram marcados')} como <b>pago{p.items.length === 1 ? '' : 's'}</b>.</p></div>
          <p className="text-2xl font-bold tabular-nums">{dinheiro(p.total)}</p>
          <div className="text-left">{itens}</div>
          <button type="button" className={botao.primario} onClick={concluir}>Concluir</button>
        </div>
      )}
      {(p.status === 'rejected' || p.status === 'cancelled') && (
        <div className="space-y-4 text-center">
          {expirado ? <Clock className="mx-auto h-12 w-12 text-red-500" aria-hidden="true" /> : <XCircle className="mx-auto h-12 w-12 text-red-500" aria-hidden="true" />}
          <div>
            <h3 className="text-lg font-bold">{p.status === 'rejected' ? 'Pagamento recusado' : expirado ? 'O PIX expirou' : 'Pagamento cancelado'}</h3>
            <p className="text-xs text-[#66635d]">{p.status === 'rejected' ? 'O pagamento não foi aprovado. Seus pedidos continuam no carrinho.' : expirado ? 'O tempo para pagar este QR Code acabou. Seus pedidos continuam no carrinho: gere um novo PIX.' : 'Este pagamento foi cancelado. Seus pedidos continuam no carrinho.'}</p>
          </div>
          <div className="flex justify-center gap-2"><button type="button" className={botao.suave} onClick={fechar}>Fechar</button><button type="button" className={botao.primario} onClick={() => void novoPix()}>Gerar novo PIX</button></div>
        </div>
      )}
      {p.status === 'pending' && (
        <div className="space-y-4">
          <p className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800"><span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />Aguardando pagamento<span className="ml-auto font-normal">expira em <b className="tabular-nums">{restante}</b></span></p>
          <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
            <div className="relative mx-auto flex h-44 w-44 items-center justify-center rounded-xl bg-white p-2 ring-1 ring-black/10"><QrDoPix pagamento={p} />{c.simulado && <span className="absolute -bottom-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold">QR de teste</span>}</div>
            <div className="text-xs">
              <p className="text-[#66635d]">Total a pagar</p>
              <p className="text-2xl font-bold tabular-nums">{dinheiro(p.total)}</p>
              <p className="text-[#9a978f]">{plural(p.items.length, 'pedido', 'pedidos')} • PIX</p>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-[#66635d]">
                <li>Abra o app do seu banco e escolha <b>Pix</b>.</li><li>Leia o <b>QR Code</b> ou use o <b>Pix Copia e Cola</b>.</li><li>Confira o valor e confirme. A baixa dos pedidos é <b>automática</b>.</li>
              </ol>
            </div>
          </div>
          <div>
            <label htmlFor="pix-codigo" className="text-[11px] font-bold text-[#66635d]">Pix Copia e Cola</label>
            <div className="mt-1 flex gap-2"><input id="pix-codigo" readOnly value={p.pix?.code ?? ''} onFocus={(e) => e.currentTarget.select()} className={`${campo} !mt-0 font-mono text-xs`} /><button type="button" className={botao.escuro} onClick={() => void copiar()}><Copy className="h-3.5 w-3.5" aria-hidden="true" /> {copiado ? 'Copiado!' : 'Copiar código'}</button></div>
          </div>
          {itens}
          {c.simulado && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-3 text-xs">
              <div className="min-w-[200px] flex-1"><b>Ambiente de testes</b><br />Nenhuma cobrança real é feita. Simule o retorno do banco:</div>
              <button type="button" className={`${botao.primario} ${botao.pequeno}`} disabled={ocupado} onClick={() => void simular('approved')}>Simular pagamento</button>
              <button type="button" className={`${botao.perigo} ${botao.pequeno}`} disabled={ocupado} onClick={() => void simular('rejected')}>Simular recusa</button>
            </div>
          )}
          <div className="flex items-center justify-between"><button type="button" className="text-xs font-bold text-red-700 underline" onClick={() => void cancelar()}>Cancelar pagamento</button><button type="button" className={botao.suave} onClick={fechar}>Pagar depois</button></div>
        </div>
      )}
    </Modal>
  );
};

/** O servidor monta o pagamento a partir do carrinho. */
async function iniciarPagamento(c: ReturnType<typeof useCredix>) {
  try {
    const { payment } = await api.post<{ payment: Pagamento }>('/checkout');
    c.setCarrinhoAberto(false);
    c.setPagamentoAberto(payment);
    await c.recarregarPagamentos();
  } catch (e: any) {
    await Promise.all([c.recarregarCarrinho(), c.recarregarPedidos()]).catch(() => undefined); // o carrinho pode ter mudado
    c.aviso(e?.message || 'Não foi possível gerar o PIX.');
  }
}

// ---------------------------------------------------------------- carrinho
export const CarrinhoGaveta: React.FC = () => {
  const c = useCredix();
  const [gerando, setGerando] = useState(false);
  const fechar = () => c.setCarrinhoAberto(false);
  useEffect(() => {
    void c.recarregarCarrinho().catch(() => undefined);
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') c.setCarrinhoAberto(false); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const n = c.carrinho.items.length;
  const tirar = c.tentar(async (id: number) => { c.setCarrinho(await api.del(`/cart/${id}`)); });
  const limpar = c.tentar(async () => { if (window.confirm('Remover todos os pedidos do carrinho?')) c.setCarrinho(await api.del('/cart')); });
  const pagar = async () => { setGerando(true); try { await iniciarPagamento(c); } finally { setGerando(false); } };
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <aside role="dialog" aria-modal="true" aria-label="Carrinho" className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-black/[0.06] p-4">
          <h2 className="text-base font-bold">Carrinho {n ? <span className="font-normal text-[#66635d]">({n})</span> : null}</h2>
          <button type="button" aria-label="Fechar carrinho" onClick={fechar} className="rounded-lg p-1.5 hover:bg-[#f3f2ef]"><X className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {n ? c.carrinho.items.map((o) => (
            <div key={o.id} className="flex items-center gap-3 rounded-xl bg-[#f3f2ef] p-3 text-xs">
              <div className="min-w-0 flex-1"><strong className="block truncate">{o.name} <small className="font-normal text-[#9a978f]">#{o.id}</small></strong><span className="text-[#66635d]">{c.nomeCliente(o.clientId) || 'Sem cliente'} · vence {dataBr(o.pay)}</span></div>
              <b className="tabular-nums">{dinheiro(o.total)}</b>
              <button type="button" aria-label={`Remover ${o.name} do carrinho`} onClick={() => void tirar(o.id)} className="rounded-md p-1 hover:bg-white"><X className="h-3.5 w-3.5" /></button>
            </div>
          )) : (
            <div className="py-16 text-center text-xs text-[#66635d]"><ShoppingCart className="mx-auto mb-2 h-8 w-8 text-[#9a978f]" aria-hidden="true" /><p className="font-bold">Seu carrinho está vazio.</p><p>Use o botão <b>Pagar</b> na Loja para adicionar pedidos.</p></div>
          )}
        </div>
        <footer className="space-y-3 border-t border-black/[0.06] p-4">
          <div className="flex items-baseline justify-between"><span className="text-xs text-[#66635d]">Total</span><strong className="text-xl tabular-nums">{dinheiro(c.carrinho.total)}</strong></div>
          <button type="button" className={`${botao.primario} w-full !py-3`} disabled={!n || gerando} onClick={() => void pagar()}>{gerando ? 'Gerando PIX…' : 'Pagar com PIX'}</button>
          {n > 0 && <button type="button" className="w-full text-center text-xs font-bold text-red-700 underline" onClick={() => void limpar()}><Trash2 className="mr-1 inline h-3 w-3" aria-hidden="true" />Esvaziar carrinho</button>}
        </footer>
      </aside>
    </div>
  );
};

// ---------------------------------------------------------------- tela
type Aba = 'pagar' | 'pagos' | 'pagamentos';

export const CredixLoja: React.FC = () => {
  const c = useCredix();
  const [aba, setAba] = useState<Aba>(c.abaPagamentos ? 'pagamentos' : 'pagar');
  const [busca, setBusca] = useState('');
  const [carteira, setCarteira] = useState('');
  // histórico
  const [filtro, setFiltro] = useState<'all' | 'approved' | 'pending' | 'failed'>('all');
  const [buscaPg, setBuscaPg] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');

  useEffect(() => { void c.recarregarPagamentos().catch(() => undefined); void c.recarregarCarrinho().catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (c.abaPagamentos) { setAba('pagamentos'); c.setAbaPagamentos(false); } }, [c.abaPagamentos]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoje = hojeIso();
  const noCarrinho = (id: number) => c.carrinho.items.some((o) => o.id === id);
  const aPagar = c.pedidos.filter((o) => !o.paid).length, pagos = c.pedidos.filter((o) => o.paid).length;

  const vitrine = useMemo(() => {
    const q = semAcento(busca).trim();
    return c.pedidos.filter((o) => o.paid === (aba === 'pagos'))
      .filter((o) => !carteira || (carteira === 'none' ? o.walletId == null : String(o.walletId) === carteira))
      .filter((o) => !q || semAcento([o.name, o.id, c.nomeCliente(o.clientId), c.nomeCarteira(o.walletId), dinheiro(o.total), dinheiro(o.net), dataBr(o.launch), dataBr(o.pay)].join(' ')).includes(q));
  }, [c.pedidos, c.nomeCliente, c.nomeCarteira, aba, busca, carteira]);

  const adicionar = c.tentar(async (o: Pedido) => { c.setCarrinho(await api.post('/cart', { orderId: o.id })); c.aviso('Adicionado ao carrinho'); });
  const remover = c.tentar(async (o: Pedido) => { c.setCarrinho(await api.del(`/cart/${o.id}`)); });

  const noEscopo = useMemo(() => {
    const q = semAcento(buscaPg).replace(/#/g, '').trim(); // aceita "#12"
    return c.pagamentos.filter((p) => {
      const dia = p.createdAt.slice(0, 10);
      if ((de && dia < de) || (ate && dia > ate)) return false;
      return !q || semAcento([p.id, dinheiro(p.total), p.username, ...p.items.map((i) => `${i.name} ${i.orderId ?? ''}`)].join(' ')).includes(q);
    });
  }, [c.pagamentos, buscaPg, de, ate]);
  const doFiltro = (p: Pagamento) => filtro === 'all' || (filtro === 'failed' ? p.status === 'rejected' || p.status === 'cancelled' : p.status === filtro);
  const historico = noEscopo.filter(doFiltro);
  const aprovados = noEscopo.filter((p) => p.status === 'approved'), pendentes = noEscopo.filter((p) => p.status === 'pending');
  const soma = (l: Pagamento[]) => l.reduce((s, p) => s + p.total, 0);

  const cancelarPendente = c.tentar(async (p: Pagamento) => {
    if (!window.confirm('Cancelar este pagamento pendente?')) return;
    await api.post(`/payments/${p.id}/cancel`);
    await c.recarregarPagamentos();
    c.aviso('Pagamento cancelado');
  });
  const exportar = () => {
    if (!historico.length) return c.aviso('Não há pagamentos para exportar');
    baixarArquivo('historico-de-pagamentos.csv', montarCsv([
      ['Pagamento', 'Data', 'Pago em', 'Status', 'Forma', 'Usuário', 'Pedido', 'Valor do pedido', 'Total do pagamento'],
      ...historico.flatMap((p) => p.items.map((i): (string | number)[] => [`#${p.id}`, carimbo(p.createdAt), p.paidAt ? carimbo(p.paidAt) : '', STATUS_PAGAMENTO[p.status].nome, nomeDoProvedor(p.provider), p.username ?? '', `${i.name}${i.orderId ? ` #${i.orderId}` : ''}`, i.amount, p.total])),
    ]));
    c.aviso('Histórico exportado');
  };

  const ABAS: [Aba, string, number | null][] = [['pagar', 'A pagar', aPagar], ['pagos', 'Pagos', pagos], ['pagamentos', 'Pagamentos', null]];

  return (
    <div className="space-y-4">
      <Titulo titulo="Loja" descricao="Escolha os pedidos, coloque no carrinho e pague todos com um único PIX."
        acoes={<button type="button" className={botao.escuro} onClick={() => c.setCarrinhoAberto(true)}><ShoppingCart className="h-4 w-4" aria-hidden="true" /> Carrinho {c.carrinho.items.length > 0 && <span className="rounded-full bg-yellow-400 px-1.5 text-[10px] text-[#141414]">{c.carrinho.items.length}</span>}</button>} />
      <div className="flex flex-wrap gap-2" role="tablist">
        {ABAS.map(([id, nome, n]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => { setAba(id); if (id === 'pagamentos') void c.recarregarPagamentos().catch(() => undefined); }}
            className={`rounded-full px-4 py-2 text-xs font-bold transition active:scale-[0.97] ${aba === id ? 'bg-[#141414] text-white' : 'bg-white ring-1 ring-black/[0.06]'}`}>{nome}{n != null && <span className="ml-1.5 opacity-60">{n}</span>}</button>
        ))}
      </div>

      {aba !== 'pagamentos' ? (
        <>
          <div className="flex flex-wrap gap-3">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pedido, cliente, valor…" aria-label="Buscar" className={`${campo} !mt-0 min-w-[200px] flex-1`} />
            <select value={carteira} onChange={(e) => setCarteira(e.target.value)} aria-label="Carteira" className={`${campo} !mt-0 !w-auto`}>
              <option value="">Todas as carteiras</option><option value="none">Sem carteira</option>
              {c.carteiras.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          {vitrine.length === 0 ? (
            <p className="rounded-2xl bg-white p-8 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">{busca ? 'Nenhum pedido encontrado.' : aba === 'pagar' ? 'Tudo pago por aqui. Nenhum pedido em aberto.' : 'Nenhum pedido pago ainda.'}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {vitrine.map((o) => {
                const meu = noCarrinho(o.id), vencido = !o.paid && o.pay < hoje;
                return (
                  <article key={o.id} className={`flex flex-col rounded-2xl bg-white p-4 ring-1 ${meu ? 'ring-2 ring-yellow-400' : 'ring-black/[0.06]'}`}>
                    <div className="flex items-start justify-between"><ShoppingCart className="h-5 w-5 text-[#9a978f]" aria-hidden="true" /><PilulaPago pago={o.paid} vencido={vencido} /></div>
                    <h3 className="mt-2 truncate text-sm font-bold">{o.name} <small className="font-normal text-[#9a978f]">#{o.id}</small></h3>
                    <p className="text-xs text-[#66635d]">{c.nomeCliente(o.clientId) || 'Sem cliente'}</p>
                    {c.nomeCarteira(o.walletId) && <p className="text-[11px] text-[#9a978f]">{c.nomeCarteira(o.walletId)}</p>}
                    <dl className="my-3 grid grid-cols-3 gap-2 text-[11px]">
                      <div><dt className="text-[#9a978f]">Lançamento</dt><dd className="font-semibold">{dataBr(o.launch)}</dd></div>
                      <div><dt className="text-[#9a978f]">Vencimento</dt><dd className={`font-semibold ${vencido ? 'text-red-600' : ''}`}>{dataBr(o.pay)}</dd></div>
                      <div><dt className="text-[#9a978f]">Líquido</dt><dd className="font-semibold tabular-nums">{dinheiro(o.net)}</dd></div>
                    </dl>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3">
                      <div><span className="block text-[10px] text-[#9a978f]">Valor</span><strong className="text-base tabular-nums">{dinheiro(o.total)}</strong></div>
                      {!o.paid && (meu
                        ? <button type="button" className={botao.suave} onClick={() => void remover(o)}><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> No carrinho</button>
                        : <button type="button" className={botao.primario} onClick={() => void adicionar(o)}><ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" /> Pagar</button>)}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Indicador rotulo="Total pago" valor={dinheiro(soma(aprovados))} tom="verde" icone={<CheckCircle2 className="h-5 w-5" />} legenda={`${plural(aprovados.length, 'pagamento aprovado', 'pagamentos aprovados')}`} />
            <Indicador rotulo="Aguardando pagamento" valor={dinheiro(soma(pendentes))} tom="ambar" icone={<Clock className="h-5 w-5" />} legenda={plural(pendentes.length, 'pendente', 'pendentes')} />
            <Indicador rotulo="Pedidos quitados" valor={aprovados.reduce((n, p) => n + p.items.length, 0)} tom="azul" icone={<ShoppingCart className="h-5 w-5" />} legenda="em pagamentos aprovados" />
          </div>
          <Cartao className="space-y-3 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <input value={buscaPg} onChange={(e) => setBuscaPg(e.target.value)} placeholder="Buscar pagamento, pedido ou valor…" aria-label="Buscar pagamentos" className={`${campo} !mt-0 min-w-[200px] flex-1`} />
              <label className="text-[11px] font-bold text-[#66635d]">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={campo} /></label>
              <label className="text-[11px] font-bold text-[#66635d]">Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={campo} /></label>
              <button type="button" className={botao.suave} onClick={() => { setBuscaPg(''); setDe(''); setAte(''); setFiltro('all'); }}>Limpar</button>
              <button type="button" className={botao.escuro} onClick={exportar}><Download className="h-4 w-4" aria-hidden="true" /> Exportar</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([['all', 'Todos'], ['approved', 'Aprovados'], ['pending', 'Pendentes'], ['failed', 'Recusados/cancelados']] as const).map(([id, nome]) => (
                <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id} className={`rounded-full px-3 py-1 text-[11px] font-bold ${filtro === id ? 'bg-yellow-400' : 'ring-1 ring-black/10'}`}>{nome}</button>
              ))}
              <span className="ml-auto self-center text-[11px] text-[#66635d]">{historico.length} de {plural(c.pagamentos.length, 'pagamento', 'pagamentos')}</span>
            </div>
          </Cartao>
          {historico.length === 0 ? (
            <p className="rounded-2xl bg-white p-8 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">{c.pagamentos.length ? 'Nenhum pagamento neste filtro.' : 'Nenhum pagamento realizado ainda. Adicione pedidos ao carrinho e finalize na Loja.'}</p>
          ) : historico.map((p) => (
            <Cartao as="article" key={p.id} className="flex flex-wrap items-start gap-4 p-4">
              <div className="min-w-[240px] flex-1">
                <div className="flex flex-wrap items-center gap-2"><strong className="text-sm">Pagamento #{p.id}</strong><PilulaPagamento status={p.status} /></div>
                <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-[#66635d]"><span>{p.status === 'approved' && p.paidAt ? `Pago em ${carimbo(p.paidAt)}` : `Criado em ${carimbo(p.createdAt)}`}</span><span>{plural(p.items.length, 'pedido', 'pedidos')}</span><span>{nomeDoProvedor(p.provider)}</span>{p.username && <span>por {p.username}</span>}</p>
                <details className="mt-2 text-xs"><summary className="cursor-pointer font-bold">Ver pedidos</summary><ul className="mt-1 space-y-1">{p.items.map((i, k) => <li key={k} className="flex justify-between gap-3"><span>{i.name}{i.orderId ? <small className="text-[#9a978f]"> #{i.orderId}</small> : null}</span><b className="tabular-nums">{dinheiro(i.amount)}</b></li>)}</ul></details>
              </div>
              <div className="text-right"><span className="block text-[10px] text-[#9a978f]">Total</span><strong className="text-lg tabular-nums">{dinheiro(p.total)}</strong>
                {p.status === 'pending' && <div className="mt-2 flex justify-end gap-2">{p.pix && <button type="button" className={`${botao.primario} ${botao.pequeno}`} onClick={() => c.setPagamentoAberto(p)}>Pagar com PIX</button>}<button type="button" className={`${botao.suave} ${botao.pequeno}`} onClick={() => void cancelarPendente(p)}>Cancelar</button></div>}
              </div>
            </Cartao>
          ))}
        </div>
      )}
    </div>
  );
};

export { iniciarPagamento };

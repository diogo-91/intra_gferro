import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, CircleOff, Clock, Factory, Package, PackageCheck, Plus, Trash2, Truck, Upload, Wallet } from 'lucide-react';
import { api, useCredix } from '../../credix/CredixContext';
import { dataBr, dinheiro, hojeLocal, plural, resumoDaCarteira, type Pedido } from '../../credix/dados';
import type { AndamentoDoPedido } from '../../utils/andamentoPedidos';
import { BOLINHAS, COLUNAS_DE_STATUS, LegendaDasBolinhas, Ponto } from '../StatusSetores';
import { BarraDeProgresso, botao, campo, Cartao, Indicador, Modal, Pilula, rotulo, Titulo } from './ui';

// Credix > Carteiras: grupos de pedidos. Ficam verdes quando todos os pedidos estão pagos.

const POR_VEZ = 50;

type Producao = { disponivel: boolean; pedidos: Record<number, AndamentoDoPedido> };
/** Onde o pedido está na fábrica: define a cor da linha. `semOrdem` e `parado` ficam vermelhos; `carregando` fica sem cor. */
type Fase = 'cancelado' | 'expedicao' | 'andamento' | 'parado' | 'semOrdem' | 'carregando';
const numeroDoPedido = (o: Pedido) => Number(/\d+/.exec(o.name)?.[0]) || 0;

const faseDoPedido = (o: Pedido, producao: Producao | null, cancelados: Set<number>): { fase: Fase; andamento?: AndamentoDoPedido } => {
  if (cancelados.has(numeroDoPedido(o))) return { fase: 'cancelado' };
  if (o.produced) return { fase: 'expedicao' }; // marcado à mão: foi feito e entregue, mesmo sem apontamento
  if (!producao || !producao.disponivel) return { fase: 'carregando' };
  const numero = numeroDoPedido(o);
  const andamento = numero ? producao.pedidos[numero] : undefined;
  if (!andamento) return { fase: 'semOrdem' };
  // pronto = já chegou na expedição (ou além); produzindo = começou e ainda não chegou; parado = nenhum setor começou.
  return { fase: andamento.situacao === 'pronto' ? 'expedicao' : andamento.situacao === 'produzindo' ? 'andamento' : 'parado', andamento };
};
const COR_DA_LINHA: Record<Fase, string> = {
  expedicao: 'bg-emerald-100 hover:bg-emerald-200/70', andamento: 'bg-yellow-100 hover:bg-yellow-200/70',
  parado: 'bg-red-100 hover:bg-red-200/70', semOrdem: 'bg-red-100 hover:bg-red-200/70', carregando: '', cancelado: 'bg-neutral-200/70 text-neutral-500',
};
type Aberta = number | 'none' | null;

const CartaoDaCarteira: React.FC<{ nome: string; pedidos: Pedido[]; cancelados?: number; orfa?: boolean; aoAbrir: () => void }> = ({ nome, pedidos, cancelados = 0, orfa, aoAbrir }) => {
  const r = resumoDaCarteira(pedidos);
  const verde = r.quitada && !orfa; // "Pedidos sem carteira" não é uma carteira de verdade: nunca fica verde
  return (
    <button type="button" onClick={aoAbrir} aria-label={`Abrir ${nome}`}
      className={`rounded-2xl p-4 text-left ring-1 transition hover:-translate-y-0.5 hover:shadow-md ${verde ? 'bg-emerald-50 ring-emerald-200' : 'bg-white ring-black/[0.06]'}`}>
      <div className="flex items-center justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${verde ? 'bg-emerald-500 text-white' : 'bg-[#f3f2ef]'}`}>{verde ? <CheckCircle2 className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${verde ? 'bg-emerald-100 text-emerald-700' : 'bg-[#f3f2ef] text-[#66635d]'}`}>
          {orfa ? 'Organizar' : r.count ? (r.quitada ? '100% paga' : `${r.pct}% paga`) : 'Sem pedidos'}
        </span>
      </div>
      <h3 className="mt-3 truncate text-sm font-bold">{nome}</h3>
      <p className="text-[11px] text-[#66635d]">{r.count ? plural(r.count, 'pedido', 'pedidos') : cancelados ? 'Só pedidos cancelados' : 'Abra para subir uma planilha de pedidos'}{cancelados > 0 && r.count > 0 ? ` · ${plural(cancelados, 'cancelado', 'cancelados')}` : ''}</p>
      <div className="my-3"><BarraDeProgresso pct={r.pct} verde={verde} /></div>
      <dl className="grid grid-cols-3 gap-2 text-[11px]">
        {[['Total', r.total], ['Pago', r.pago], ['Em aberto', r.emAberto]].map(([t, v]) => (
          <div key={t as string}><dt className="text-[#9a978f]">{t as string}</dt><dd className="font-bold tabular-nums">{dinheiro(v as number)}</dd></div>
        ))}
      </dl>
    </button>
  );
};

const NomeDaCarteiraModal: React.FC<{ editando: { id: number; name: string } | null; aoFechar: () => void; aoCriar: (id: number) => void }> = ({ editando, aoFechar, aoCriar }) => {
  const c = useCredix();
  const [nome, setNome] = useState(editando?.name ?? '');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const salvar = c.tentar(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setOcupado(true);
    try {
      if (editando) {
        await api.put(`/wallets/${editando.id}`, { name: nome.trim() });
        await c.recarregarCarteiras();
        aoFechar();
        c.aviso('Carteira renomeada');
        return;
      }
      const w = await api.post<{ id: number; name: string }>('/wallets', { name: nome.trim() });
      await c.recarregarCarteiras();
      aoCriar(w.id);
      c.aviso(`Carteira "${w.name}" criada`);
      if (arquivo) await c.importarPlanilha(arquivo, w.id); // sobe os pedidos direto para esta carteira
    } finally { setOcupado(false); }
  });
  return (
    <Modal titulo={editando ? 'Renomear carteira' : 'Nova carteira'} aoFechar={aoFechar} largura="max-w-md">
      <form onSubmit={(e) => void salvar(e)} className="space-y-3">
        <label className={rotulo}>Nome da carteira<input autoFocus required maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={campo} placeholder="Ex.: Carteira Varejo Abril" /></label>
        {!editando && (
          <div className="rounded-xl border border-dashed border-black/15 p-3 text-xs">
            <p className="text-[#66635d]">{arquivo ? `Arquivo: ${arquivo.name}` : 'Planilha .xlsx ou .csv. Você também pode subir depois, dentro da carteira.'}</p>
            <button type="button" className={`${botao.suave} mt-2`} onClick={() => seletor.current?.click()}><Upload className="h-3.5 w-3.5" aria-hidden="true" /> Escolher planilha</button>
            <input ref={seletor} type="file" accept=".xlsx,.csv" hidden onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={botao.suave} onClick={aoFechar}>Cancelar</button>
          <button type="submit" className={botao.primario} disabled={ocupado}>{editando ? 'Salvar' : 'Criar carteira'}</button>
        </div>
      </form>
    </Modal>
  );
};

export const CredixCarteiras: React.FC = () => {
  const c = useCredix();
  const [aberta, setAberta] = useState<Aberta>(null);
  const [visiveis, setVisiveis] = useState(POR_VEZ);
  // Status de produção de cada pedido (vem do Apontamento). Só busca quando uma carteira é aberta.
  const [producao, setProducao] = useState<Producao | null>(null);
  useEffect(() => {
    if (aberta === null) return;
    let ativo = true;
    api.get<Producao>('/producao').then((r) => { if (ativo) setProducao(r); }).catch(() => { if (ativo) setProducao({ disponivel: false, pedidos: {} }); });
    return () => { ativo = false; };
  }, [aberta]);
  // Pedidos cancelados (Nomus ou PCP): aparecem marcados e o valor não entra nas contas.
  const [cancelados, setCancelados] = useState<Set<number>>(() => new Set());
  const numerosDosPedidos = Array.from(new Set<number>(c.pedidos.map((o) => numeroDoPedido(o)).filter((n) => n > 0))).sort((a, b) => a - b).join(',');
  useEffect(() => {
    if (!numerosDosPedidos) return;
    let ativo = true;
    api.get<{ cancelados: number[] }>(`/cancelados?numeros=${numerosDosPedidos}`).then((r) => { if (ativo) setCancelados(new Set(r.cancelados)); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [numerosDosPedidos]);
  const [janela, setJanela] = useState<'nova' | { id: number; name: string } | null>(null);
  const [destino, setDestino] = useState('');
  const planilha = useRef<HTMLInputElement>(null);

  const pedidosDe = (id: Aberta) => c.pedidos.filter((o) => (id === 'none' ? o.walletId == null : o.walletId === id));
  const canceladoNaLista = (o: Pedido) => cancelados.has(numeroDoPedido(o));
  const ativosDe = (id: Aberta) => pedidosDe(id).filter((o) => !canceladoNaLista(o)); // o que vale para as contas
  const abrir = (id: Aberta) => { setAberta(id); setVisiveis(POR_VEZ); window.scrollTo({ top: 0 }); };

  if (aberta === null) {
    const linhas = c.carteiras.map((w) => ({ w, r: resumoDaCarteira(ativosDe(w.id)) }));
    const sem = resumoDaCarteira(ativosDe('none'));
    const quitadas = linhas.filter((l) => l.r.quitada).length;
    const emAberto = linhas.reduce((s, l) => s + l.r.abertos.length, 0) + sem.abertos.length;
    const valorAberto = linhas.reduce((s, l) => s + l.r.emAberto, 0) + sem.emAberto;
    return (
      <div className="space-y-4">
        <Titulo titulo="Carteiras" descricao="Agrupe os pedidos e acompanhe quanto de cada carteira já foi pago."
          acoes={<button type="button" className={botao.primario} onClick={() => setJanela('nova')}><Plus className="h-4 w-4" aria-hidden="true" /> Nova carteira</button>} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Indicador rotulo="Carteiras" valor={c.carteiras.length} tom="azul" icone={<Wallet className="h-5 w-5" />} legenda={c.carteiras.length ? 'cadastradas' : 'crie a primeira'} />
          <Indicador rotulo="100% pagas" valor={quitadas} tom="verde" icone={<CheckCircle2 className="h-5 w-5" />} legenda={quitadas === 1 ? 'carteira quitada' : 'carteiras quitadas'} />
          <Indicador rotulo="Em aberto" valor={dinheiro(valorAberto)} tom="ambar" icone={<Clock className="h-5 w-5" />} legenda={`${plural(emAberto, 'pedido', 'pedidos')} a pagar`} />
        </div>
        {linhas.length || pedidosDe('none').length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {linhas.map(({ w }) => <CartaoDaCarteira key={w.id} nome={w.name} pedidos={ativosDe(w.id)} cancelados={pedidosDe(w.id).filter(canceladoNaLista).length} aoAbrir={() => abrir(w.id)} />)}
            {pedidosDe('none').length > 0 && <CartaoDaCarteira nome="Pedidos sem carteira" pedidos={ativosDe('none')} cancelados={pedidosDe('none').filter(canceladoNaLista).length} orfa aoAbrir={() => abrir('none')} />}
          </div>
        ) : (
          <p className="rounded-2xl bg-white p-8 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">Nenhuma carteira ainda. Clique em <b>Nova carteira</b>, dê um nome e suba os pedidos.</p>
        )}
        {janela && <NomeDaCarteiraModal editando={janela === 'nova' ? null : janela} aoFechar={() => setJanela(null)} aoCriar={(id) => { setJanela(null); abrir(id); }} />}
      </div>
    );
  }

  const orfa = aberta === 'none';
  const carteira = orfa ? { id: 0, name: 'Pedidos sem carteira' } : c.carteiras.find((w) => w.id === aberta);
  if (!carteira) { setAberta(null); return null; }
  const todos = pedidosDe(aberta); // todos aparecem na tabela
  const lista = ativosDe(aberta); // só os não cancelados entram nas contas
  const r = resumoDaCarteira(lista);
  const qtdeCancelados = todos.length - lista.length;

  const pagar = c.tentar(async () => {
    const abertos = lista.filter((o) => !o.paid);
    if (!abertos.length) return;
    c.setCarrinho(await api.post('/cart', { orderIds: abertos.map((o) => o.id) }));
    c.aviso(`${plural(abertos.length, 'pedido adicionado', 'pedidos adicionados')} ao carrinho`);
    c.setCarrinhoAberto(true); // abre o carrinho para finalizar o pagamento
  });
  const moverTodos = c.tentar(async () => {
    const para = Number(destino);
    if (!para) return c.aviso('Escolha a carteira de destino');
    const res = await api.post<{ moved: number }>(`/wallets/${para}/assign`, { unassigned: true });
    await c.recarregarPedidos();
    abrir(para);
    c.aviso(plural(res.moved, 'pedido movido', 'pedidos movidos'));
  });
  const excluir = c.tentar(async () => {
    const n = todos.length;
    if (!window.confirm(n ? `Excluir a carteira "${carteira.name}" e seus ${plural(n, 'pedido', 'pedidos')}? Essa ação não pode ser desfeita.` : `Excluir a carteira "${carteira.name}"?`)) return;
    await api.del(`/wallets/${carteira.id}`);
    setAberta(null);
    await Promise.all([c.recarregarPedidos(), c.recarregarCarteiras(), c.recarregarCarrinho(), c.recarregarPagamentos()]);
    c.aviso('Carteira excluída');
  });
  const mudarStatus = c.tentar(async (o: Pedido, paid: boolean) => {
    await api.put(`/orders/${o.id}`, { paid });
    await Promise.all([c.recarregarPedidos(), c.recarregarCarrinho()]); // pedido pago sai do carrinho
    c.aviso(paid ? `Pedido ${o.name} marcado como pago` : `Pedido ${o.name} marcado como não pago`);
  });
  const alternarProduzido = c.tentar(async (o: Pedido) => {
    await api.put(`/orders/${o.id}`, { produced: !o.produced });
    await c.recarregarPedidos();
    c.aviso(!o.produced ? `Pedido ${o.name} marcado como produzido e entregue` : `Pedido ${o.name} voltou a seguir o Apontamento`);
  });
  const excluirPedido = c.tentar(async (o: Pedido) => {
    if (!window.confirm(`Excluir o pedido ${o.name} (${dinheiro(o.total)}) desta carteira? Essa ação não pode ser desfeita.`)) return;
    await api.del(`/orders/${o.id}`);
    await Promise.all([c.recarregarPedidos(), c.recarregarCarteiras(), c.recarregarCarrinho(), c.recarregarPagamentos()]);
    c.aviso('Pedido excluído');
  });
  // Números do topo, por fase de produção.
  const fases = lista.map((o) => faseDoPedido(o, producao, cancelados).fase);
  const por = (...f: Fase[]) => { const l = lista.filter((_, i) => f.includes(fases[i])); return { n: l.length, valor: l.reduce((s, o) => s + o.total, 0) }; };
  const emAndamento = por('andamento'), naExpedicao = por('expedicao'), naoIniciados = por('parado', 'semOrdem');
  const semOrdem = por('semOrdem').n;
  const carregandoFases = !producao;
  const hoje = hojeLocal();
  const vencidos = lista.filter((o) => !o.paid && o.pay < hoje);
  const subir = c.tentar(async (file: File | undefined) => {
    if (planilha.current) planilha.current.value = '';
    if (file) await c.importarPlanilha(file, carteira.id);
  });

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => setAberta(null)} className="inline-flex items-center gap-1 text-xs font-bold underline"><ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Voltar para carteiras</button>
      <Titulo titulo={carteira.name} descricao={todos.length ? `${plural(todos.length, 'pedido', 'pedidos')} nesta carteira${qtdeCancelados ? ` · ${plural(qtdeCancelados, 'cancelado', 'cancelados')}` : ''}${r.quitada ? ' · 100% paga' : ''}` : 'Esta carteira ainda não tem pedidos. Suba uma planilha para começar.'}
        acoes={orfa ? (
          <>
            <select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Mover para a carteira" className={`${campo} !mt-0 !w-auto`}>
              <option value="">Mover todos para a carteira…</option>
              {c.carteiras.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <button type="button" className={botao.primario} disabled={!c.carteiras.length} onClick={() => void moverTodos()}>Mover</button>
          </>
        ) : (
          <>
            <button type="button" className={botao.escuro} onClick={() => planilha.current?.click()}><Upload className="h-4 w-4" aria-hidden="true" /> Subir pedidos (planilha)</button>
            <button type="button" className={botao.suave} onClick={() => c.setPedidoNovo({ carteira: carteira.id })}><Plus className="h-4 w-4" aria-hidden="true" /> Novo pedido</button>
            <input ref={planilha} type="file" accept=".xlsx,.csv" hidden onChange={(e) => void subir(e.target.files?.[0])} />
          </>
        )} />

      {todos.length > 0 && (
        <div className={`grid gap-3 sm:grid-cols-2 ${qtdeCancelados ? 'xl:grid-cols-3' : 'xl:grid-cols-5'}`}>
          <Indicador rotulo="Pedidos" valor={r.count} tom="azul" icone={<Package className="h-5 w-5" />} legenda={`${dinheiro(r.total)} no total${qtdeCancelados ? ' (sem cancelados)' : ''}`} />
          <Indicador rotulo="Em andamento" valor={carregandoFases ? '…' : emAndamento.n} tom="ambar" icone={<Factory className="h-5 w-5" />} legenda={carregandoFases ? 'consultando a fábrica' : `${dinheiro(emAndamento.valor)} em produção`} />
          <Indicador rotulo="Na expedição" valor={carregandoFases ? '…' : naExpedicao.n} tom="verde" icone={<Truck className="h-5 w-5" />} legenda={carregandoFases ? 'consultando a fábrica' : `${dinheiro(naExpedicao.valor)} prontos da produção`} />
          <Indicador rotulo="Sem processo" valor={carregandoFases ? '…' : naoIniciados.n} tom="vermelho" icone={<CircleOff className="h-5 w-5" />} legenda={carregandoFases ? 'consultando a fábrica' : `${dinheiro(naoIniciados.valor)}${semOrdem ? ` · ${semOrdem} sem ordem` : ''}`} />
          <Indicador rotulo="Vencidos a pagar" valor={vencidos.length} tom={vencidos.length ? 'vermelho' : 'cinza'} icone={<AlertTriangle className="h-5 w-5" />} legenda={vencidos.length ? dinheiro(vencidos.reduce((s, o) => s + o.total, 0)) : 'nenhum vencido'} />
          {qtdeCancelados > 0 && <Indicador rotulo="Cancelados" valor={qtdeCancelados} tom="cinza" icone={<Ban className="h-5 w-5" />} legenda={`${dinheiro(todos.filter(canceladoNaLista).reduce((s, o) => s + o.total, 0))} fora das contas`} />}
        </div>
      )}
      {producao && !producao.disponivel && <p role="status" className="rounded-xl bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800">O Apontamento de Produção não respondeu: as cores e os status de produção não estão disponíveis agora.</p>}

      <Cartao className={`p-5 ${r.quitada ? '!bg-emerald-50 ring-emerald-200' : ''}`}>
        <div className="flex flex-wrap items-center gap-5">
          <div className="text-center"><p className="text-3xl font-bold tabular-nums">{r.pct}%</p><p className="text-[11px] text-[#66635d]">paga</p></div>
          <div className="min-w-[240px] flex-1 space-y-3">
            <BarraDeProgresso pct={r.pct} verde={r.quitada} grande />
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[['Total', dinheiro(r.total)], ['Pago', dinheiro(r.pago)], ['Em aberto', dinheiro(r.emAberto)], ['Pedidos a pagar', String(r.abertos.length)]].map(([t, v]) => (
                <div key={t}><dt className="text-[#9a978f]">{t}</dt><dd className="font-bold tabular-nums">{v}</dd></div>
              ))}
            </dl>
          </div>
          {r.quitada ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Tudo pago</span>
            : r.count > 0 && <button type="button" className={botao.primario} onClick={() => void pagar()}>Pagar pedidos em aberto · {plural(r.abertos.length, 'pedido', 'pedidos')} · {dinheiro(r.emAberto)}</button>}
        </div>
      </Cartao>

      {todos.length > 0 && (
        <Cartao>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-[#141414] text-left text-white">
                <tr>
                  {['Pedido', 'Cliente', 'Lançamento', 'Pagamento', 'Valor total', 'Valor líquido', 'Status'].map((t, i) => <th key={i} rowSpan={2} className="whitespace-nowrap px-3 py-2 font-bold">{t}</th>)}
                  <th colSpan={COLUNAS_DE_STATUS.length} scope="colgroup" className="whitespace-nowrap border-l border-black bg-yellow-400 px-2 py-1.5 text-center font-extrabold text-neutral-900">Status de produção e logística</th>
                  <th rowSpan={2} aria-label="Ações" />
                </tr>
                <tr>{COLUNAS_DE_STATUS.map((s, i) => <th key={s.id} scope="col" className={`w-[58px] px-1 py-1.5 text-center font-bold ${i === 0 ? 'border-l border-white/20' : ''}`}>{s.nome}</th>)}</tr>
              </thead>
              <tbody>
                {todos.slice(0, visiveis).map((o) => {
                  const cancelado = canceladoNaLista(o);
                  return (
                  <tr key={o.id} className={`border-t border-black/[0.06] ${COR_DA_LINHA[faseDoPedido(o, producao, cancelados).fase]}`}>
                    <td className="px-3 py-2.5 font-semibold">{o.name} <span className="font-normal text-[#9a978f]">#{o.id}</span>{cancelado && <span className="ml-2 inline-flex rounded-full bg-neutral-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Cancelado</span>}</td>
                    <td className="px-3 py-2.5">{c.nomeCliente(o.clientId) || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{dataBr(o.launch)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{dataBr(o.pay)}</td>
                    <td className={`whitespace-nowrap px-3 py-2.5 ${cancelado ? 'line-through' : ''}`}>{dinheiro(o.total)}</td>
                    <td className={`whitespace-nowrap px-3 py-2.5 ${cancelado ? 'line-through' : ''}`}>{dinheiro(o.net)}</td>
                    <td className="px-3 py-2.5">
                      {cancelado ? <Pilula tom="cinza" icone="nao">Cancelado</Pilula> : (
                        <select value={o.paid ? '1' : '0'} onChange={(e) => void mudarStatus(o, e.target.value === '1')} aria-label={`Status de pagamento do pedido ${o.name}`} title="Clique para mudar o status"
                          className={`cursor-pointer rounded-full border-0 py-0.5 pl-2.5 pr-1 text-[11px] font-bold outline-none ring-1 ring-black/15 focus-visible:ring-2 focus-visible:ring-yellow-500 ${o.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          <option value="0">✕ Não pago</option>
                          <option value="1">✓ Pago</option>
                        </select>
                      )}
                    </td>
                    {(() => {
                      const numero = Number(/\d+/.exec(o.name)?.[0]);
                      const andamento = numero ? producao?.pedidos[numero] : undefined;
                      if (o.produced) return COLUNAS_DE_STATUS.map((s, i) => <td key={s.id} className={`px-1 py-2.5 text-center ${i === 0 ? 'border-l border-black/[0.06]' : ''}`}><Ponto bolinha="ok" rotulo={`${s.nome}: feito (marcado como produzido e entregue)`} /></td>);
                      if (!producao) return <td colSpan={COLUNAS_DE_STATUS.length} className="border-l border-black/[0.06] px-2 py-2.5 text-center text-[#9a978f]">carregando…</td>;
                      if (!andamento) return <td colSpan={COLUNAS_DE_STATUS.length} className="border-l border-black/[0.06] px-2 py-2.5 text-center text-[#9a978f]">{producao.disponivel ? 'sem ordem de produção' : 'Apontamento indisponível'}</td>;
                      return COLUNAS_DE_STATUS.map((s, i) => {
                        const bolinha = andamento.porSetor?.[s.id];
                        return <td key={s.id} className={`px-1 py-2.5 text-center ${i === 0 ? 'border-l border-black/[0.06]' : ''}`}>{bolinha ? <Ponto bolinha={bolinha} rotulo={`${s.nome}: ${BOLINHAS[bolinha].nome.toLowerCase()}`} /> : <span className="text-[#c8c6bf]">–</span>}</td>;
                      });
                    })()}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <button type="button" className={`${botao.suave} ${botao.pequeno} mr-1.5 ${o.produced ? '!bg-emerald-600 !text-white' : ''}`} aria-pressed={Boolean(o.produced)} aria-label={`${o.produced ? 'Desmarcar' : 'Marcar'} o pedido ${o.name} como produzido e entregue`} title={o.produced ? 'Marcado como produzido e entregue (clique para desfazer)' : 'Marcar como produzido e entregue (não apontado no Nomus)'} onClick={() => void alternarProduzido(o)}><PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /></button>
                      <button type="button" className={`${botao.suave} ${botao.pequeno}`} aria-label={`Mover ${o.name} para outra carteira`} onClick={() => c.setPedidoParaMover(o)}>Mover</button>
                      <button type="button" className={`${botao.suave} ${botao.pequeno} ml-1.5 !text-red-700`} aria-label={`Excluir o pedido ${o.name}`} title="Excluir pedido" onClick={() => void excluirPedido(o)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] px-4 py-2.5">
            <LegendaDasBolinhas />
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#66635d]">
              {[['bg-yellow-200', 'Em andamento'], ['bg-emerald-200', 'Já na expedição ou marcado como produzido'], ['bg-red-200', 'Sem nenhum processo'], ['bg-neutral-300', 'Cancelado (valor fora das contas)']].map(([cor, t]) => <li key={t} className="flex items-center gap-1.5"><i className={`h-3 w-5 rounded ${cor}`} /> {t}</li>)}
            </ul>
          </div>
          <footer className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3 text-xs text-[#66635d]">
            <span>Mostrando {Math.min(visiveis, todos.length)} de {todos.length} pedidos</span>
            {visiveis < todos.length && <button type="button" className={`${botao.suave} ${botao.pequeno}`} onClick={() => setVisiveis((v) => v + POR_VEZ)}>Mostrar mais</button>}
          </footer>
        </Cartao>
      )}

      {!orfa && (
        <div className="flex gap-4 text-xs">
          <button type="button" className="font-bold underline" onClick={() => setJanela({ id: carteira.id, name: carteira.name })}>Renomear carteira</button>
          <button type="button" className="font-bold text-red-700 underline" onClick={() => void excluir()}>Excluir carteira</button>
        </div>
      )}
      {janela && janela !== 'nova' && <NomeDaCarteiraModal editando={janela} aoFechar={() => setJanela(null)} aoCriar={() => setJanela(null)} />}
    </div>
  );
};

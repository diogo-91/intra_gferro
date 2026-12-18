import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FilePlus2, History, Loader2, Search } from 'lucide-react';
import { materiaisDoItem, montarTexto, sugerirTinta, type ItemOS, type PedidoOS, type RegistroOS, type TintaEscolhida } from '../ordemServico';

// Dashboard > Ordem de Serviço: cria a ordem no Nomus a partir do pedido e mostra o registro de tudo que foi criado.

const ENDERECO = '/api/dashboard/ordem-servico';
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const SITUACAO: Record<RegistroOS['status'], [string, string]> = {
  criada: ['Criada', 'bg-emerald-100 text-emerald-800'],
  enviando: ['Sem confirmação', 'bg-amber-100 text-amber-900'],
  incerta: ['Conferir no Nomus', 'bg-amber-100 text-amber-900'],
  erro: ['Não criada', 'bg-red-100 text-red-800'],
};

async function pedir(caminho: string, opcoes?: RequestInit) {
  const resposta = await fetch(caminho, { credentials: 'include', cache: 'no-store', ...opcoes });
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok || !corpo) throw new Error(corpo?.error || 'Não foi possível falar com o servidor.');
  return corpo;
}

interface Escolha { marcado: boolean; tintas: TintaEscolhida[]; texto: string | null }

const escolhaInicial = (item: ItemOS): Escolha => {
  const tinta = sugerirTinta(item.medidas, item.opcoes, item.produto);
  return { marcado: !item.bloqueio && !item.jaCriadas.length && !item.etapasFaltando.length, tintas: tinta ? [tinta] : [], texto: null };
};

const Aviso: React.FC<{ tom?: 'erro' | 'alerta'; children: React.ReactNode }> = ({ tom = 'alerta', children }) => (
  <p role="alert" className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${tom === 'erro' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> <span>{children}</span>
  </p>
);

const CartaoDoItem: React.FC<{ pedido: PedidoOS; item: ItemOS; escolha: Escolha; mudar: (e: Escolha) => void }> = ({ pedido, item, escolha, mudar }) => {
  const texto = escolha.texto ?? montarTexto(pedido, item, escolha.tintas).replace(/\r\n/g, '\n');
  const trocarTinta = (posicao: number, parte: Partial<TintaEscolhida> & { codigo: string }) => {
    const tintas = [...escolha.tintas];
    if (!parte.codigo) tintas.splice(posicao, 1);
    else tintas[posicao] = { lados: 1, ...tintas[posicao], ...parte };
    mudar({ ...escolha, tintas, texto: null });
  };
  return (
    <article className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={escolha.marcado} disabled={Boolean(item.bloqueio)} onChange={(e) => mudar({ ...escolha, marcado: e.target.checked })} className="mt-1 h-4 w-4 accent-yellow-500" />
        <span className="min-w-0">
          <span className="block text-sm font-bold">Item {Number(item.item) || item.item} · {item.produto}</span>
          <span className="block text-xs text-[#66635d]">{item.quantidade} {item.unidade} · entrega {item.entrega || '—'}</span>
        </span>
      </label>
      <div className="mt-3 space-y-3">
        {item.bloqueio && <Aviso>{item.bloqueio}</Aviso>}
        {item.etapasFaltando.length > 0 && <Aviso tom="erro">O roteiro deste produto no Nomus não tem <b>{item.etapasFaltando.join(' e ')}</b>: a ordem sairia sem essa etapa. Complete o roteiro no Nomus e busque o pedido de novo (o sistema leva até 10 minutos para ver a mudança).</Aviso>}
        {item.jaCriadas.length > 0 && <Aviso>Este item já tem ordem: <b>{item.jaCriadas.join(', ')}</b>. Marque só se quiser criar mesmo assim.</Aviso>}
        {!item.bloqueio && (
          <>
            {item.opcoes.length > 0 && (
              <div className="flex flex-wrap items-end gap-3">
                {[0, 1].slice(0, escolha.tintas.length ? 2 : 1).map((posicao) => (
                  <div key={posicao} className="flex items-end gap-2">
                    <label className="text-[11px] font-bold text-[#66635d]">{posicao === 0 ? 'Tinta' : '2ª cor (se tiver)'}
                      <select value={escolha.tintas[posicao]?.codigo ?? ''} onChange={(e) => trocarTinta(posicao, { codigo: e.target.value })} className="mt-1 block max-w-[320px] rounded-lg border border-black/10 bg-white px-2 py-1.5 text-xs font-normal text-[#141414]">
                        <option value="">Sem tinta</option>
                        {item.opcoes.map((o) => <option key={o.codigo} value={o.codigo}>{o.descricao}</option>)}
                      </select>
                    </label>
                    {escolha.tintas[posicao] && (
                      <select aria-label="Lados pintados" value={escolha.tintas[posicao].lados} onChange={(e) => trocarTinta(posicao, { codigo: escolha.tintas[posicao].codigo, lados: Number(e.target.value) as 1 | 2 })} className="rounded-lg border border-black/10 bg-white px-2 py-1.5 text-xs">
                        <option value={1}>1 lado</option>
                        <option value={2}>2 lados</option>
                      </select>
                    )}
                  </div>
                ))}
              </div>
            )}
            {item.opcoes.length > 0 && !escolha.tintas.length && <p className="text-[11px] font-semibold text-amber-800">Este produto aceita tinta: escolha a cor, ou deixe “Sem tinta”.</p>}
            {!materiaisDoItem(item, escolha.tintas).length && <p className="text-[11px] text-[#9a978f]">O produto não tem lista de materiais no Nomus.</p>}
            <label className="block text-[11px] font-bold text-[#66635d]">Texto que vai nas “Informações adicionais do produto”
              <textarea value={texto} onChange={(e) => mudar({ ...escolha, texto: e.target.value })} rows={Math.min(18, texto.split('\n').length + 1)} className="mt-1 block w-full rounded-xl border border-black/10 bg-[#fbfaf8] p-3 font-mono text-xs font-normal leading-relaxed text-[#141414]" />
            </label>
            {escolha.texto !== null && <button type="button" onClick={() => mudar({ ...escolha, texto: null })} className="text-[11px] font-bold underline">Voltar ao texto automático</button>}
          </>
        )}
      </div>
    </article>
  );
};

const NovaOrdem: React.FC<{ aoCriar: () => void }> = ({ aoCriar }) => {
  const [numero, setNumero] = useState('');
  const [pedido, setPedido] = useState<PedidoOS | null>(null);
  const [escolhas, setEscolhas] = useState<Record<number, Escolha>>({});
  const [ocupado, setOcupado] = useState<'buscando' | 'criando' | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState<RegistroOS[]>([]);

  const buscar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado('buscando'); setErro(''); setPedido(null); setResultado([]); setConfirmando(false);
    try {
      const achado: PedidoOS = await pedir(`${ENDERECO}/pedido/${encodeURIComponent(numero.replace(/\D/g, '') || '0')}`);
      setPedido(achado);
      setEscolhas(Object.fromEntries(achado.itens.map((i) => [i.idItem, escolhaInicial(i)])));
    } catch (falha: any) {
      setErro(falha.message);
    }
    setOcupado(null);
  };

  const marcados = pedido?.itens.filter((i) => escolhas[i.idItem]?.marcado) ?? [];

  const criar = async () => {
    if (!pedido) return;
    setOcupado('criando'); setErro('');
    try {
      const corpo = await pedir(ENDERECO, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numero: pedido.codigo,
          repetir: marcados.some((i) => i.jaCriadas.length > 0),
          itens: marcados.map((i) => ({ idItem: i.idItem, texto: escolhas[i.idItem].texto ?? montarTexto(pedido, i, escolhas[i.idItem].tintas) })),
        }),
      });
      setResultado(corpo.registros);
      setPedido(null);
      aoCriar();
    } catch (falha: any) {
      setErro(falha.message);
    }
    setOcupado(null); setConfirmando(false);
  };

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void buscar(e)} className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
        <label className="text-xs font-bold">Número do pedido
          <input value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="numeric" placeholder="Ex.: 2138" className="mt-1 block w-44 rounded-lg border border-black/10 px-3 py-2 text-sm font-normal" />
        </label>
        <button type="submit" disabled={!numero.trim() || ocupado !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-[#141414] px-4 py-2.5 text-xs font-bold text-white transition active:scale-[0.97] disabled:opacity-40">
          {ocupado === 'buscando' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />} Buscar pedido
        </button>
        {ocupado === 'buscando' && <span className="text-xs text-[#66635d]">Lendo o pedido no Nomus. Pode levar até um minuto.</span>}
      </form>

      {erro && <Aviso tom="erro">{erro}</Aviso>}

      {resultado.map((r) => (
        <div key={r.id} role="status" className="flex items-start gap-2 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/[0.06]">
          {r.status === 'criada' ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />}
          <p>
            {r.status === 'criada'
              ? <>Ordem nº <b>{r.idOrdem}</b> criada no Nomus: {r.nomeOrdem}.</>
              : <><b>{SITUACAO[r.status][0]}</b>: {r.nomeOrdem}. {r.erro}{r.status === 'incerta' && ' Confira no Nomus antes de tentar de novo.'}</>}
          </p>
        </div>
      ))}

      {pedido && (
        <>
          <section className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
            <h2 className="text-base font-bold">{pedido.codigo} · {pedido.cliente}</h2>
            <p className="text-xs text-[#66635d]">{pedido.cidade || 'Cidade não informada'} · A receber: <b>{pedido.aReceber.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</b></p>
          </section>
          {pedido.aviso && <Aviso>{pedido.aviso}</Aviso>}
          {pedido.itens.map((item) => (
            <CartaoDoItem key={item.idItem} pedido={pedido} item={item} escolha={escolhas[item.idItem]} mudar={(e) => { setEscolhas((atual) => ({ ...atual, [item.idItem]: e })); setConfirmando(false); }} />
          ))}
          <div className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
            {confirmando ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-[240px] flex-1 text-xs font-semibold">Criar {marcados.length} {marcados.length === 1 ? 'ordem' : 'ordens'} no Nomus? Para desfazer, é preciso apagar pela tela do Nomus.</p>
                <button type="button" onClick={() => setConfirmando(false)} disabled={ocupado !== null} className="rounded-lg px-3 py-2 text-xs font-bold ring-1 ring-black/10 disabled:opacity-40">Cancelar</button>
                <button type="button" onClick={() => void criar()} disabled={ocupado !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-xs font-bold transition active:scale-[0.97] disabled:opacity-40">
                  {ocupado === 'criando' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Sim, criar
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmando(true)} disabled={!marcados.length} className="inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2.5 text-xs font-bold transition active:scale-[0.97] disabled:opacity-40">
                <FilePlus2 className="h-4 w-4" aria-hidden="true" /> Criar ordem de serviço ({marcados.length})
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const Registros: React.FC<{ versao: number }> = ({ versao }) => {
  const [lista, setLista] = useState<RegistroOS[] | null>(null);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista((await pedir(`${ENDERECO}/registros`)).registros);
      setErro('');
    } catch (falha: any) {
      setErro(falha.message);
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  const visiveis = useMemo(() => {
    const termo = filtro.trim().toLowerCase();
    return (lista ?? []).filter((r) => !termo || [r.pedido, r.cliente, r.nomeOrdem, r.por, r.produto, String(r.idOrdem ?? '')].some((v) => v.toLowerCase().includes(termo)));
  }, [lista, filtro]);

  return (
    <div className="space-y-3">
      <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Pesquisar pedido, cliente, ordem ou quem criou" aria-label="Pesquisar nos registros" className="w-full rounded-xl border border-black/10 bg-white px-4 py-2.5 text-sm" />
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {lista && !visiveis.length && <p className="rounded-2xl bg-white p-5 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">{lista.length ? 'Nada encontrado.' : 'Nenhuma ordem criada por esta tela ainda.'}</p>}
      {visiveis.length > 0 && (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/[0.06]">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-[#141414] text-left text-white">
              <tr>{['Quando', 'Quem criou', 'Nº da ordem', 'Pedido', 'Cliente', 'Produto', 'Quantidade', 'Situação', ''].map((c, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-bold">{c}</th>)}</tr>
            </thead>
            <tbody>
              {visiveis.map((r) => (
                <React.Fragment key={r.id}>
                  <tr className="border-t border-black/[0.06] align-top">
                    <td className="whitespace-nowrap px-3 py-2">{quando(r.em)}</td>
                    <td className="px-3 py-2">{r.por}</td>
                    <td className="px-3 py-2 font-bold">{r.idOrdem ?? '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-bold">{r.pedido} · {Number(r.item) || r.item}</td>
                    <td className="px-3 py-2">{r.cliente}</td>
                    <td className="px-3 py-2">{r.produto}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.quantidade} {r.unidade}</td>
                    <td className="px-3 py-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${SITUACAO[r.status][1]}`}>{SITUACAO[r.status][0]}</span></td>
                    <td className="px-3 py-2"><button type="button" onClick={() => setAberto(aberto === r.id ? null : r.id)} aria-expanded={aberto === r.id} className="font-bold underline">{aberto === r.id ? 'Fechar' : 'Ver texto'}</button></td>
                  </tr>
                  {aberto === r.id && (
                    <tr className="bg-[#fbfaf8]"><td colSpan={9} className="px-3 py-2">
                      <p className="mb-1 font-bold">{r.nomeOrdem}</p>
                      {r.erro && <p className="mb-1 text-red-800">{r.erro}</p>}
                      <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed">{r.texto}</pre>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const OrdemServico: React.FC = () => {
  const [aba, setAba] = useState<'nova' | 'registros'>('nova');
  const [versao, setVersao] = useState(0);
  return (
    <div className="space-y-4">
      <header className="rounded-2xl bg-[#141414] p-5 text-white">
        <h1 className="text-xl font-bold">Ordem de Serviço</h1>
        <p className="text-xs text-white/70">Cria a ordem no Nomus a partir do pedido. O pedido, o cliente e o material vão escritos na ordem: o Nomus não deixa vincular o pedido por aqui.</p>
      </header>
      <div className="flex gap-2" role="tablist">
        {([['nova', 'Nova ordem', FilePlus2], ['registros', 'Registros', History]] as const).map(([id, nome, Icone]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition active:scale-[0.97] ${aba === id ? 'bg-[#141414] text-white' : 'bg-white ring-1 ring-black/[0.06]'}`}>
            <Icone className="h-4 w-4" aria-hidden="true" /> {nome}
          </button>
        ))}
      </div>
      {/* A aba de criação fica montada: trocar para os registros não apaga o pedido que está sendo preparado. */}
      <div hidden={aba !== 'nova'}><NovaOrdem aoCriar={() => setVersao((v) => v + 1)} /></div>
      {aba === 'registros' && <Registros versao={versao} />}
    </div>
  );
};

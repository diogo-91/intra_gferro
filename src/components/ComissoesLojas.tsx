import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, HandCoins, Loader2, Upload } from 'lucide-react';
import { mesesComDados, resumoDoMes, somarLinhas, type DadosComissoesLojas, type LinhaVendedor } from '../comissoesLojas';
import { chaveDia, formatDataIsoParaBr } from '../utils/format';

// Comissões como estão nas planilhas das lojas, por loja, vendedor e mês. Os números não vêm do Nomus: são os
// lançados pelas lojas, enviados no arquivo que o banco local gera.

interface Resposta {
  guardado: { dados: DadosComissoesLojas; enviadoPor: string; enviadoEm: string } | null;
  podeEnviar: boolean;
}

const METRICAS = [['comissao', 'Comissão'], ['comissaoFrete', 'Comissão de frete'], ['recebido', 'Recebido'], ['vendas', 'Vendas']] as const;
type Metrica = (typeof METRICAS)[number][0];

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dec = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = (n: number) => n.toLocaleString('pt-BR');
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const rotuloMes = (mes: string, curto = false) => {
  const [ano, m] = mes.split('-').map(Number);
  const texto = new Date(ano, m - 1, 1).toLocaleDateString('pt-BR', { month: curto ? 'short' : 'long' }).replace('.', '');
  return `${texto.charAt(0).toLocaleUpperCase('pt-BR')}${texto.slice(1)}${curto ? '' : ` de ${ano}`}`;
};
const nomeBonito = (nome: string) => nome.toLocaleLowerCase('pt-BR').split(' ').map((p, i) => (i > 0 && ['da', 'de', 'do', 'das', 'dos', 'e'].includes(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1))).join(' ');

const cabecalho = 'border-b border-neutral-200 px-2 py-2 text-left align-bottom text-[10px] font-extrabold uppercase leading-tight tracking-wide text-neutral-500';
const celula = 'border-b border-neutral-100 px-2 py-2 text-[11.5px] text-neutral-800';
const num = 'text-right tabular-nums';
const cartao = 'rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm';
const botao = 'inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-bold text-neutral-700 hover:border-yellow-400 hover:bg-yellow-50 disabled:opacity-50';
const chip = (ativo: boolean) => `rounded-xl border px-3 py-1.5 text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 ${ativo ? 'border-yellow-400 bg-yellow-300 text-neutral-900' : 'border-neutral-200 bg-white text-neutral-700 hover:border-yellow-400'}`;

export const ComissoesLojas: React.FC = () => {
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mes, setMes] = useState('');
  const [anoTodo, setAnoTodo] = useState(false);
  const [metrica, setMetrica] = useState<Metrica>('comissao');
  const [aberto, setAberto] = useState('');
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/financeiro/comissoes-lojas');
      const corpo = await r.json().catch(() => null);
      if (!r.ok || !corpo || !('guardado' in corpo)) throw new Error(corpo?.error || 'Não foi possível carregar as comissões das planilhas.');
      setResposta(corpo);
      setErro('');
    } catch (e: any) {
      setErro(e.message);
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const dados = resposta?.guardado?.dados ?? null;
  const meses = useMemo(() => (dados ? mesesComDados(dados) : []), [dados]);
  // Abre no mês atual; sem lançamentos nele, no último que tiver.
  const mesAtual = chaveDia(new Date()).slice(0, 7);
  const mesVisto = meses.includes(mes) ? mes : meses.includes(mesAtual) ? mesAtual : meses[meses.length - 1] ?? '';
  const porMes = useMemo(() => new Map(meses.map((m) => [m, resumoDoMes(dados!, m)])), [dados, meses]);
  const linhas = porMes.get(mesVisto) ?? [];
  const total = somarLinhas(linhas);
  const nomeDaLoja = (id: string) => dados?.lojas.find((l) => l.id === id)?.nome ?? id;
  const avisosDoMes = (dados?.avisos ?? []).filter((a) => a.mes === mesVisto);

  const enviar = async (escolhido: File) => {
    setEnviando(true);
    setErro('');
    setAviso('');
    try {
      let corpo: unknown;
      try { corpo = JSON.parse(await escolhido.text()); } catch { throw new Error('Esse arquivo não é o comissoes-lojas.json.'); }
      const r = await fetch('/api/financeiro/comissoes-lojas', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const resultado = await r.json().catch(() => null);
      if (!r.ok) throw new Error(resultado?.error || 'Não foi possível enviar o arquivo.');
      setAviso(`Arquivo recebido: ${inteiro(resultado.pedidos)} lançamentos.`);
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setEnviando(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  };

  const baixarCsv = () => {
    const esc = (x: unknown) => { const s = String(x ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const valor = (n: number) => n.toFixed(2).replace('.', ',');
    const saida: unknown[][] = [['Mês', 'Loja', 'Vendedor', 'Pedidos', 'Vendas (R$)', 'Recebido (R$)', 'Comissão (R$)', 'Comissão frete (R$)', 'Outros valores na linha da comissão (R$)', '3% por pedido (R$)']];
    const doPeriodo = anoTodo ? meses : [mesVisto];
    for (const m of doPeriodo) for (const l of porMes.get(m) ?? []) saida.push([rotuloMes(m), nomeDaLoja(l.loja), nomeBonito(l.vendedor), l.pedidos.length, valor(l.vendas), valor(l.recebido), l.comissao === null ? '' : valor(l.comissao), valor(l.comissaoFrete), valor(l.outros), valor(l.porPedido)]);
    saida.push([], ['Mês', 'Loja', 'Vendedor', 'Data', 'Pedido', 'Valor vendas (R$)', 'Valor recebido (R$)', 'Parafusos (un)', 'Parafusos (R$)', 'Frete (R$)', 'Comissão frete (R$)', 'Termo de aceite', '3% por pedido (R$)']);
    for (const m of doPeriodo) for (const l of porMes.get(m) ?? []) for (const p of l.pedidos) saida.push([rotuloMes(m), nomeDaLoja(l.loja), nomeBonito(l.vendedor), p.data ? formatDataIsoParaBr(p.data) : '—', p.pedido, valor(p.venda), valor(p.recebido), p.parafusosUn, valor(p.parafusosValor), valor(p.frete), valor(p.comissaoFrete), p.termo, valor(p.comissaoPedido)]);
    const texto = saida.map((l) => l.map(esc).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + texto + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `comissoes-lojas-${anoTodo ? 'ano' : mesVisto}.csv` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const lojas = dados?.lojas ?? [];

  /** Ano todo: vendedores da loja nas linhas, meses nas colunas. */
  const tabelaDoAno = (lojaId: string) => {
    const porVendedor = new Map<string, Map<string, number>>();
    for (const m of meses) for (const l of porMes.get(m) ?? []) {
      if (l.loja !== lojaId) continue;
      const doVendedor = porVendedor.get(l.vendedor) ?? new Map<string, number>();
      doVendedor.set(m, l[metrica] ?? 0);
      porVendedor.set(l.vendedor, doVendedor);
    }
    const soma = (valores: Iterable<number>) => [...valores].reduce((s, v) => s + v, 0);
    const vendedores = [...porVendedor].sort((a, b) => soma(b[1].values()) - soma(a[1].values()));
    if (!vendedores.length) return null;
    const doMes = (m: string) => soma(vendedores.map(([, v]) => v.get(m) ?? 0));
    return (
      <div key={lojaId} className={cartao}>
        <h2 className="mb-2 text-sm font-extrabold text-neutral-900">{nomeDaLoja(lojaId)}</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead><tr>
              <th className={cabecalho}>Vendedor</th>
              {meses.map((m) => <th key={m} className={`${cabecalho} text-right`}><button type="button" onClick={() => { setMes(m); setAnoTodo(false); }} title={`Abrir ${rotuloMes(m)}`} className="font-extrabold uppercase underline decoration-neutral-300 underline-offset-2 hover:text-neutral-900">{rotuloMes(m, true)}</button></th>)}
              <th className={`${cabecalho} text-right`}>Ano (R$)</th>
            </tr></thead>
            <tbody>
              {vendedores.map(([vendedor, valores]) => (
                <tr key={vendedor}>
                  <td className={`${celula} whitespace-nowrap font-semibold`}>{nomeBonito(vendedor)}</td>
                  {meses.map((m) => <td key={m} className={`${celula} ${num} ${valores.has(m) ? '' : 'text-neutral-300'}`}>{valores.has(m) ? dec(valores.get(m)!) : '—'}</td>)}
                  <td className={`${celula} ${num} font-extrabold`}>{dec(soma(valores.values()))}</td>
                </tr>
              ))}
              <tr className="bg-neutral-50 font-extrabold">
                <td className={celula}>Total da loja</td>
                {meses.map((m) => <td key={m} className={`${celula} ${num}`}>{dec(doMes(m))}</td>)}
                <td className={`${celula} ${num}`}>{dec(soma(meses.map(doMes)))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const pedidosDo = (l: LinhaVendedor) => (
    <table className="w-full border-collapse">
      <thead><tr>
        <th className={cabecalho}>Data</th><th className={cabecalho}>Pedido</th><th className={`${cabecalho} text-right`}>Venda (R$)</th><th className={`${cabecalho} text-right`}>Recebido (R$)</th><th className={`${cabecalho} text-right`}>Parafusos (un)</th><th className={`${cabecalho} text-right`}>Parafusos (R$)</th><th className={`${cabecalho} text-right`}>Frete (R$)</th><th className={`${cabecalho} text-right`}>Com. frete (R$)</th><th className={cabecalho}>Termo de aceite</th>{l.porPedido !== 0 && <th className={`${cabecalho} text-right`}>3% por pedido (R$)</th>}
      </tr></thead>
      <tbody>
        {l.pedidos.map((p, i) => (
          <tr key={i}>
            <td className={`${celula} whitespace-nowrap`}>{p.data ? formatDataIsoParaBr(p.data) : '—'}</td>
            <td className={`${celula} whitespace-nowrap font-semibold`}>{p.pedido || '—'}</td>
            <td className={`${celula} ${num}`}>{dec(p.venda)}</td>
            <td className={`${celula} ${num}`}>{dec(p.recebido)}</td>
            <td className={`${celula} ${num}`}>{p.parafusosUn ? inteiro(p.parafusosUn) : '—'}</td>
            <td className={`${celula} ${num}`}>{p.parafusosValor ? dec(p.parafusosValor) : '—'}</td>
            <td className={`${celula} ${num}`}>{p.frete ? dec(p.frete) : '—'}</td>
            <td className={`${celula} ${num}`}>{p.comissaoFrete ? dec(p.comissaoFrete) : '—'}</td>
            <td className={celula}>{p.termo || '—'}</td>
            {l.porPedido !== 0 && <td className={`${celula} ${num}`}>{p.comissaoPedido ? dec(p.comissaoPedido) : '—'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-yellow-200 to-yellow-100 shadow-md shadow-yellow-400/20"><HandCoins className="h-[22px] w-[22px] text-yellow-500" aria-hidden="true" /></span>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500">Dashboard › Financeiro › <b className="text-neutral-900">Comissões</b></span>
            <h1 className="text-[22px] font-black leading-tight tracking-tight text-neutral-900">Comissões das lojas</h1>
            <p className="mt-1 max-w-3xl text-xs leading-snug text-neutral-500">Os valores como estão nas planilhas de cada loja, por loja, vendedor e mês.{resposta?.guardado ? ` Enviado em ${dataHora(resposta.guardado.enviadoEm)} por ${resposta.guardado.enviadoPor}.` : ''}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {resposta?.podeEnviar && (
            <>
              <input ref={arquivo} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviar(f); }} />
              <button type="button" onClick={() => arquivo.current?.click()} disabled={enviando} className={botao}>{enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />} Enviar arquivo</button>
            </>
          )}
          <button type="button" onClick={baixarCsv} disabled={!dados} className={botao}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Baixar Excel (CSV)</button>
        </div>
      </div>

      {erro && <div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {erro}</div>}
      {aviso && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{aviso}</div>}

      {!resposta && !erro && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" aria-label="Carregando" /></div>}
      {resposta && !dados && (
        <div className={`${cartao} text-center text-sm text-neutral-600`}>
          Nenhuma planilha foi enviada ainda.
          {resposta.podeEnviar ? ' Clique em “Enviar arquivo” e escolha o comissoes-lojas.json gerado pelo banco local.' : ' Peça a um administrador para enviar o arquivo.'}
        </div>
      )}

      {dados && (
        <>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mês">
            {meses.map((m) => <button key={m} type="button" onClick={() => { setMes(m); setAnoTodo(false); }} aria-pressed={!anoTodo && m === mesVisto} title={rotuloMes(m)} className={chip(!anoTodo && m === mesVisto)}>{rotuloMes(m, true)}</button>)}
            <span className="mx-1 h-5 w-px bg-neutral-200" aria-hidden="true" />
            <button type="button" onClick={() => setAnoTodo(true)} aria-pressed={anoTodo} className={chip(anoTodo)}>Ano todo</button>
          </div>

          {anoTodo ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="O que mostrar">
                <span className="mr-1 text-[10.5px] font-extrabold uppercase tracking-wide text-neutral-500">Mostrar</span>
                {METRICAS.map(([id, rotulo]) => <button key={id} type="button" onClick={() => setMetrica(id)} aria-pressed={metrica === id} className={chip(metrica === id)}>{rotulo}</button>)}
              </div>
              <section className="space-y-4" aria-label="Ano por loja">{lojas.map((l) => tabelaDoAno(l.id))}</section>
            </>
          ) : (
            <>
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores">
                {([['Comissão', total.comissao, 'linha “COMISSÃO” das planilhas'], ['Comissão de frete', total.comissaoFrete, ''], ['Vendas', total.vendas, `${inteiro(total.pedidos)} lançamentos`], ['Recebido', total.recebido, '']] as const).map(([titulo, valor, nota], i) => (
                  <div key={titulo} className={`${cartao} ${i === 0 ? 'border-yellow-300 bg-yellow-50/60' : ''}`}>
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-neutral-500">{titulo}</span>
                    <strong className="mt-1 block text-2xl font-black text-neutral-900">{brl(valor)}</strong>
                    <small className="text-[11px] text-neutral-400">{nota}</small>
                  </div>
                ))}
              </section>

              <section className="space-y-4" aria-label="Resumo por loja">
                {lojas.map((loja) => {
                  const daLoja = linhas.filter((l) => l.loja === loja.id);
                  if (!daLoja.length) return null;
                  const t = somarLinhas(daLoja);
                  // Colunas que só algumas lojas usam aparecem quando há valor.
                  const comOutros = t.outros !== 0, comPorPedido = t.porPedido !== 0;
                  return (
                    <div key={loja.id} className={cartao}>
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h2 className="text-sm font-extrabold text-neutral-900">{loja.nome}</h2>
                        <span className="text-[11px] text-neutral-500">vendas {brl(t.vendas)} · comissão <b className="text-neutral-900">{brl(t.comissao)}</b> · frete {brl(t.comissaoFrete)}</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse">
                          <thead><tr>
                            <th className={cabecalho}>Vendedor</th><th className={`${cabecalho} text-right`}>Pedidos</th><th className={`${cabecalho} text-right`}>Vendas (R$)</th><th className={`${cabecalho} text-right`}>Recebido (R$)</th><th className={`${cabecalho} text-right`}>Taxa</th><th className={`${cabecalho} text-right`}>Comissão (R$)</th><th className={`${cabecalho} text-right`}>Com. frete (R$)</th>{comOutros && <th className={`${cabecalho} text-right`} title="Valores escritos na própria linha COMISSÃO da planilha">Outros na linha (R$)</th>}{comPorPedido && <th className={`${cabecalho} text-right`} title="Coluna da planilha com a comissão pedido a pedido, sobre a venda">3% por pedido (R$)</th>}
                          </tr></thead>
                          <tbody>
                            {daLoja.map((l) => {
                              const chave = `${mesVisto}|${l.loja}|${l.vendedor}`;
                              const expandido = aberto === chave;
                              return (
                                <React.Fragment key={l.vendedor}>
                                  <tr className={expandido ? 'bg-yellow-50' : 'hover:bg-yellow-50/50'}>
                                    <td className={`${celula} font-semibold`}>
                                      <button type="button" onClick={() => setAberto(expandido ? '' : chave)} aria-expanded={expandido} title="Ver os pedidos" className="text-left font-semibold underline decoration-neutral-300 underline-offset-2 hover:decoration-yellow-500">{nomeBonito(l.vendedor)}</button>
                                      {l.comissao === null && <span className="mt-0.5 block text-[10.5px] font-bold text-amber-700">Sem a linha de comissão na planilha</span>}
                                    </td>
                                    <td className={`${celula} ${num}`}>{inteiro(l.pedidos.length)}</td>
                                    <td className={`${celula} ${num}`}>{dec(l.vendas)}</td>
                                    <td className={`${celula} ${num}`}>{dec(l.recebido)}</td>
                                    <td className={`${celula} ${num}`}>{l.taxa === null ? '—' : `${(l.taxa * 100).toLocaleString('pt-BR')}%`}</td>
                                    <td className={`${celula} ${num} font-extrabold`}>{l.comissao === null ? '—' : dec(l.comissao)}</td>
                                    <td className={`${celula} ${num}`}>{dec(l.comissaoFrete)}</td>
                                    {comOutros && <td className={`${celula} ${num}`}>{l.outros ? dec(l.outros) : '—'}</td>}
                                    {comPorPedido && <td className={`${celula} ${num}`}>{l.porPedido ? dec(l.porPedido) : '—'}</td>}
                                  </tr>
                                  {expandido && <tr><td colSpan={7 + Number(comOutros) + Number(comPorPedido)} className="border-b border-neutral-200 bg-neutral-50 p-3"><div className="max-h-[420px] overflow-auto rounded-xl border border-neutral-200 bg-white">{pedidosDo(l)}</div></td></tr>}
                                </React.Fragment>
                              );
                            })}
                            <tr className="bg-neutral-50 font-extrabold">
                              <td className={celula}>Total da loja</td>
                              <td className={`${celula} ${num}`}>{inteiro(t.pedidos)}</td>
                              <td className={`${celula} ${num}`}>{dec(t.vendas)}</td>
                              <td className={`${celula} ${num}`}>{dec(t.recebido)}</td>
                              <td className={celula} />
                              <td className={`${celula} ${num}`}>{dec(t.comissao)}</td>
                              <td className={`${celula} ${num}`}>{dec(t.comissaoFrete)}</td>
                              {comOutros && <td className={`${celula} ${num}`}>{dec(t.outros)}</td>}
                              {comPorPedido && <td className={`${celula} ${num}`}>{dec(t.porPedido)}</td>}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </section>

              {avisosDoMes.length > 0 && (
                <details className={`${cartao} text-xs text-neutral-600`}>
                  <summary className="cursor-pointer text-sm font-extrabold text-neutral-900">Pontos para conferir na planilha deste mês ({avisosDoMes.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {avisosDoMes.map((a, i) => <li key={i}><b className="text-neutral-800">{nomeDaLoja(a.loja)}{a.linha ? `, linha ${a.linha}` : ''}{a.pedido ? `, ${a.pedido}` : ''}:</b> {a.tipo}{a.detalhe ? ` — ${a.detalhe}` : ''}</li>)}
                  </ul>
                </details>
              )}
            </>
          )}

          {dados.avisos.some((a) => a.mes === null) && (
            <details className={`${cartao} text-xs text-neutral-600`}>
              <summary className="cursor-pointer text-sm font-extrabold text-neutral-900">Pedidos repetidos nas planilhas ({dados.avisos.filter((a) => a.mes === null).length})</summary>
              <ul className="mt-2 space-y-1">
                {dados.avisos.filter((a) => a.mes === null).map((a, i) => <li key={i}><b className="text-neutral-800">{a.pedido}:</b> {a.tipo} — {a.detalhe}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
};

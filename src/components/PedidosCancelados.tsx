import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, Download, Loader2, Printer, RefreshCw, Search, Undo2, X } from 'lucide-react';
import { calcularCancelados, cancelamentosPorVendedor, somarCancelados, type LinhaCancelada, type OrigemData, type PedidoCancelado } from '../cancelados';
import { formatDataIsoParaBr } from '../utils/format';

// Cancelados (Dashboard Financeiro): os pedidos cancelados emitidos no mês atual e nos dois anteriores, com o que foi
// recebido, a comissão (mesma regra da tela Comissões) e o saldo negativo. A data de cancelamento pode ser corrigida aqui.

interface Resposta {
  meses: string[];
  atualizadoEm: string | null;
  carregando?: boolean;
  atualizando?: boolean;
  avisos: string[];
  pedidos: PedidoCancelado[];
  removidos?: Array<{ numero: number; codigo: string; por: string; em: string }>;
  semValor?: string[];
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const negativo = (n: number) => (n > 0 ? `−${brl(n)}` : brl(0));
const hora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const MINUSCULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
const nomeBonito = (nome: string) => nome.toLocaleLowerCase('pt-BR').split(' ').map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1))).join(' ');
const nomeDoMes = (mes: string) => {
  const texto = new Date(`${mes}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', ' ');
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
};
const ORIGEM: Record<OrigemData, string> = { informada: 'informada aqui', pcp: 'registro do PCP', intranet: 'vista pela intranet' };
const escaparHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const CABECALHO = ['Pedido', 'Data de cancelamento', 'Pago pelo cliente', 'Cadastrado nos recebíveis', 'Comissão', 'Saldo negativo'];

let ultima: Resposta | null = null; // ao voltar para a tela ela aparece na hora e atualiza por baixo

export function PedidosCancelados() {
  const [dados, setDados] = useState<Resposta | null>(ultima);
  const [erro, setErro] = useState('');
  const [atualizando, setAtualizando] = useState(false);
  const [mes, setMes] = useState('');
  const [busca, setBusca] = useState('');

  const carregar = useCallback(async (forcar = false) => {
    if (forcar) setAtualizando(true);
    try {
      const resposta = await fetch(`/api/financeiro/cancelados${forcar ? '?atualizar=1' : ''}`);
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok || !corpo) throw new Error(corpo?.error || `Não foi possível carregar (o servidor respondeu ${resposta.status}).`);
      ultima = corpo;
      setDados(corpo);
      setErro('');
    } catch (e: any) {
      setErro(e.message);
    } finally {
      if (forcar) setAtualizando(false);
    }
  }, []);

  const lendo = !!dados?.carregando;
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void carregar(); }, lendo ? 8_000 : 60_000);
    return () => clearInterval(t);
  }, [carregar, lendo]);

  const todas = useMemo(() => calcularCancelados(dados?.pedidos ?? []), [dados]);
  const linhas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return todas.filter((l) => (!mes || l.dataEmissao.startsWith(mes)) && (!termo || `${l.codigo} ${l.cliente ?? ''} ${l.vendedor}`.toLocaleLowerCase('pt-BR').includes(termo)));
  }, [todas, mes, busca]);
  const total = useMemo(() => somarCancelados(linhas), [linhas]);
  const vendedores = useMemo(() => cancelamentosPorVendedor(linhas), [linhas]);
  const periodo = mes ? nomeDoMes(mes) : (dados?.meses ?? []).map(nomeDoMes).join(', ');

  const salvarData = async (numero: number, data: string | null) => {
    try {
      const resposta = await fetch('/api/financeiro/cancelados/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numero, data }) });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível salvar a data.');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    }
  };

  /** Digitado em reais ("1.329,30"); vazio volta para a soma das parcelas. */
  const salvarCadastrado = async (numero: number, texto: string) => {
    const limpo = texto.replace(/[^\d,.-]/g, '').trim();
    const valor = limpo === '' ? null : Number(limpo.replace(/\./g, '').replace(',', '.'));
    if (valor !== null && !Number.isFinite(valor)) { setErro('Digite o valor em reais, por exemplo 1.329,30.'); return; }
    try {
      const resposta = await fetch('/api/financeiro/cancelados/cadastrado', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numero, valor }) });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível salvar o valor.');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const removerDaTela = async (numero: number, remover: boolean) => {
    try {
      const resposta = await fetch('/api/financeiro/cancelados/remover', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numero, remover }) });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível atualizar a lista.');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const celulas = (l: LinhaCancelada) => [l.cliente ? `${l.codigo} · ${nomeBonito(l.cliente)}` : l.codigo, l.dataCancelamento ? formatDataIsoParaBr(l.dataCancelamento) : '—', brl(l.valorRecebido), brl(l.valorCadastrado ?? l.valorTotal), brl(l.comissao), negativo(l.saldoNegativo)];
  const rodape = () => ['TOTAL', `${total.pedidos} pedidos`, brl(total.valorRecebido), brl(total.valorCadastrado), brl(total.comissao), negativo(total.saldoNegativo)];

  /** Imprime só o relatório (sem o menu da intranet), por um quadro escondido. */
  const imprimir = () => {
    const linha = (c: string[], marca = 'td') => `<tr>${c.map((x) => `<${marca}>${escaparHtml(x)}</${marca}>`).join('')}</tr>`;
    const quadro = document.createElement('iframe');
    quadro.style.cssText = 'position:fixed;width:0;height:0;border:0';
    document.body.append(quadro);
    const doc = quadro.contentDocument!;
    doc.open();
    doc.write(`<!doctype html><meta charset="utf-8"><title>Pedidos cancelados</title><style>
      @page{size:A4 landscape;margin:12mm} body{font:11px Arial,sans-serif;color:#111} h1{font-size:16px;margin:0 0 2px} p{margin:0 0 10px;color:#555}
      table{width:100%;border-collapse:collapse} th,td{border:1px solid #ccc;padding:4px 6px;text-align:right} th:nth-child(-n+2),td:nth-child(-n+2){text-align:left}
      th{background:#eee} thead{display:table-header-group} tr{break-inside:avoid} tfoot td{font-weight:bold;background:#f6f6f6}</style>
      <h1>GFERRO — Pedidos cancelados</h1><p>${escaparHtml(periodo)} · emitido em ${escaparHtml(new Date().toLocaleString('pt-BR'))}</p>
      <table><thead>${linha(CABECALHO, 'th')}</thead><tbody>${linhas.map((l) => linha(celulas(l))).join('')}</tbody><tfoot>${linha(rodape())}</tfoot></table>`);
    doc.close();
    quadro.contentWindow!.focus();
    quadro.contentWindow!.print();
    setTimeout(() => quadro.remove(), 60_000);
  };

  const baixarCsv = () => {
    const esc = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const num = (n: number) => n.toFixed(2).replace('.', ',');
    const tabela = [
      [...CABECALHO, 'Cliente', 'Vendedor', 'Emissão'],
      ...linhas.map((l) => [l.codigo, l.dataCancelamento ? formatDataIsoParaBr(l.dataCancelamento) : '', num(l.valorRecebido), num(l.valorCadastrado ?? l.valorTotal), num(l.comissao), num(-l.saldoNegativo), l.cliente ? nomeBonito(l.cliente) : '', nomeBonito(l.vendedor), formatDataIsoParaBr(l.dataEmissao)]),
      ['TOTAL', '', num(total.valorRecebido), num(total.valorCadastrado), num(total.comissao), num(-total.saldoNegativo), '', '', ''],
    ];
    const url = URL.createObjectURL(new Blob(['﻿' + tabela.map((l) => l.map(esc).join(';')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `pedidos-cancelados-${mes || 'periodo'}.csv` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const botao = 'inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-bold text-neutral-700 hover:border-yellow-400 hover:bg-yellow-50 disabled:opacity-50';
  const cartao = 'rounded-2xl border border-neutral-200 bg-white p-4';
  const rotulo = 'text-[10.5px] font-extrabold uppercase tracking-wide text-neutral-500';
  const valor = 'mt-1 block text-2xl font-black tabular-nums text-neutral-900';
  const td = 'px-3 py-2 text-right tabular-nums whitespace-nowrap';
  const chip = (ativo: boolean) => `rounded-xl border px-4 py-2 text-xs font-bold ${ativo ? 'border-yellow-400 bg-yellow-300 text-neutral-900' : 'border-neutral-200 bg-white text-neutral-600 hover:border-yellow-400'}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-yellow-200 to-yellow-100 shadow-md shadow-yellow-400/20"><Ban className="h-[22px] w-[22px] text-yellow-600" aria-hidden="true" /></span>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500">Dashboard › Financeiro › <b className="text-neutral-900">Cancelados</b></span>
            <h1 className="text-[22px] font-black leading-tight tracking-tight text-neutral-900">Pedidos cancelados</h1>
            <p className="mt-1 max-w-3xl text-xs leading-snug text-neutral-500">Pedidos emitidos no mês atual e nos dois anteriores que foram cancelados. Saldo negativo = só a diferença entre o que o cliente pagou e o que foi cadastrado nos recebíveis (ex.: pagou R$ 500, cadastrado R$ 430 = R$ 70) + comissão (regra da tela Comissões).</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void carregar(true)} disabled={atualizando} className={botao}><RefreshCw className={`h-3.5 w-3.5 ${atualizando ? 'animate-spin' : ''}`} aria-hidden="true" /> Atualizar</button>
          <button type="button" onClick={imprimir} disabled={linhas.length === 0} className={botao}><Printer className="h-3.5 w-3.5" aria-hidden="true" /> Imprimir / PDF</button>
          <button type="button" onClick={baixarCsv} disabled={linhas.length === 0} className={botao}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Baixar Excel (CSV)</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMes('')} aria-pressed={!mes} className={chip(!mes)}>Os 3 meses</button>
        {(dados?.meses ?? []).map((m) => <button key={m} type="button" onClick={() => setMes(m)} aria-pressed={mes === m} className={chip(mes === m)}>{nomeDoMes(m)}</button>)}
        <label className="ml-auto flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2">
          <Search className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pedido, cliente ou vendedor" aria-label="Buscar pedido, cliente ou vendedor" className="w-52 bg-transparent text-xs outline-none" />
        </label>
        {dados?.atualizadoEm && <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400">lido em {hora(dados.atualizadoEm)}{dados.atualizando && <><Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> atualizando…</>}</span>}
      </div>

      {erro && <div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {erro}</div>}
      {dados?.avisos.map((a) => <div key={a} className="rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-xs text-yellow-800">{a}</div>)}

      {!dados || dados.carregando ? (
        <div role="status" className="flex flex-col items-center gap-2 py-16 text-xs text-neutral-500"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" aria-hidden="true" /> Primeira leitura no Nomus: pode levar um ou dois minutos.</div>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Indicadores">
            <div className={cartao}><span className={rotulo}>Pedidos cancelados</span><strong className={valor}>{total.pedidos}</strong><small className="text-[11px] text-neutral-400">{total.comRecebimento} com dinheiro recebido</small></div>
            <div className={cartao}><span className={rotulo}>Pago pelo cliente</span><strong className={valor}>{brl(total.valorRecebido)}</strong><small className="text-[11px] text-neutral-400">o que entrou nos recebíveis</small></div>
            <div className={cartao}><span className={rotulo}>Cadastrado nos recebíveis</span><strong className={valor}>{brl(total.valorCadastrado)}</strong><small className="text-[11px] text-neutral-400">soma das parcelas</small></div>
            <div className={cartao}><span className={rotulo}>Comissão</span><strong className={valor}>{brl(total.comissao)}</strong><small className="text-[11px] text-neutral-400">recebido e frete</small></div>
            <div className={`${cartao} border-red-200 bg-red-50/60`}><span className="text-[10.5px] font-extrabold uppercase tracking-wide text-red-700">Saldo negativo</span><strong className="mt-1 block text-2xl font-black tabular-nums text-red-700">{negativo(total.saldoNegativo)}</strong><small className="text-[11px] text-neutral-500">pago − cadastrado + comissão</small></div>
          </section>

          <section className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
            <table className="w-full text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[10.5px] uppercase tracking-wide text-neutral-500">
                <tr>{CABECALHO.map((c, i) => <th key={c} className={`px-3 py-2.5 font-extrabold ${i < 2 ? 'text-left' : 'text-right'}`}>{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {linhas.map((l) => (
                  <tr key={l.numero} className="hover:bg-yellow-50/50">
                    <td className="px-3 py-2"><b className="text-neutral-900">{l.codigo}</b><button type="button" onClick={() => { if (window.confirm(`Remover o ${l.codigo} desta tela? Ele sai da lista e dos totais; dá para devolver depois.`)) void removerDaTela(l.numero, true); }} title="Remover da tela" aria-label={`Remover o ${l.codigo} da tela`} className="ml-2 inline-flex rounded p-0.5 align-middle text-neutral-300 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" aria-hidden="true" /></button><span className="block text-[11px] text-neutral-400">{l.cliente ? `${nomeBonito(l.cliente)} · vendedor ` : 'vendedor '}{nomeBonito(l.vendedor)} · emitido {formatDataIsoParaBr(l.dataEmissao)}</span></td>
                    <td className="px-3 py-2">
                      <input type="date" key={l.dataCancelamento ?? ''} defaultValue={l.dataCancelamento ?? ''} aria-label={`Data de cancelamento do ${l.codigo}`}
                        onBlur={(e) => { const nova = e.target.value; if (nova !== (l.dataCancelamento ?? '') && (nova === '' || nova >= '2020-01-01')) void salvarData(l.numero, nova || null); }}
                        className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs tabular-nums focus:border-yellow-400 focus:outline-none" />
                      <span className="block text-[10.5px] text-neutral-400">{l.origemData ? ORIGEM[l.origemData] : 'sem registro: preencha'}</span>
                    </td>
                    <td className={td}>{brl(l.valorRecebido)}</td>
                    <td className={td}>
                      <input inputMode="decimal" key={`${l.numero}-${l.valorCadastrado ?? ''}`} defaultValue={(l.valorCadastrado ?? l.valorTotal).toFixed(2).replace('.', ',')} aria-label={`Cadastrado nos recebíveis do ${l.codigo}`}
                        onBlur={(e) => { const antes = (l.valorCadastrado ?? l.valorTotal).toFixed(2).replace('.', ','); if (e.target.value.trim() !== antes) void salvarCadastrado(l.numero, e.target.value); }}
                        className={`w-28 rounded-lg border bg-white px-2 py-1 text-right text-xs tabular-nums focus:border-yellow-400 focus:outline-none ${l.cadastradoInformado ? 'border-yellow-300' : 'border-neutral-200'}`} />
                      <span className="block text-[10.5px] text-neutral-400">{l.cadastradoInformado ? 'informado aqui' : 'soma das parcelas'}</span>
                    </td>
                    <td className={td}>{brl(l.comissao)}</td>
                    <td className={`${td} font-bold text-red-700`}>{negativo(l.saldoNegativo)}</td>
                  </tr>
                ))}
                {linhas.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-neutral-400">Nenhum pedido cancelado neste filtro.</td></tr>}
              </tbody>
              {linhas.length > 0 && (
                <tfoot className="border-t-2 border-neutral-200 bg-neutral-50 font-black text-neutral-900">
                  <tr><td className="px-3 py-2.5">TOTAL</td><td className="px-3 py-2.5">{total.pedidos} pedidos</td><td className={td}>{brl(total.valorRecebido)}</td><td className={td}>{brl(total.valorCadastrado)}</td><td className={td}>{brl(total.comissao)}</td><td className={`${td} text-red-700`}>{negativo(total.saldoNegativo)}</td></tr>
                </tfoot>
              )}
            </table>
          </section>

          {!!dados.semValor?.length && (
            <p className="text-[11px] text-neutral-500"><span className="font-bold">Ocultos por não terem valor (nada pago e nada cadastrado):</span> {dados.semValor.join(', ')}.</p>
          )}

          {!!dados.removidos?.length && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
              <span className="font-bold">Removidos da tela:</span>
              {dados.removidos.map((r) => (
                <span key={r.numero} className="inline-flex items-center gap-1">{r.codigo}<button type="button" onClick={() => void removerDaTela(r.numero, false)} title={`Devolver o ${r.codigo} à lista (removido por ${r.por})`} aria-label={`Devolver o ${r.codigo} à lista`} className="rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"><Undo2 className="h-3 w-3" aria-hidden="true" /></button></span>
              ))}
            </p>
          )}

          {vendedores.length > 0 && (
            <section className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
              <h2 className="px-3 pt-3 text-sm font-black text-neutral-900">Por vendedor</h2>
              <table className="mt-2 w-full text-xs">
                <thead className="border-b border-neutral-200 text-[10.5px] uppercase tracking-wide text-neutral-500">
                  <tr><th className="px-3 py-2 text-left">Vendedor</th><th className="px-3 py-2 text-right">Pedidos</th><th className="px-3 py-2 text-right">Pago pelo cliente</th><th className="px-3 py-2 text-right">Cadastrado nos recebíveis</th><th className="px-3 py-2 text-right">Comissão</th><th className="px-3 py-2 text-right">Saldo negativo</th></tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {vendedores.map((v) => (
                    <tr key={v.vendedor}><td className="px-3 py-2 font-bold text-neutral-900">{nomeBonito(v.vendedor)}</td><td className={td}>{v.pedidos}</td><td className={td}>{brl(v.valorRecebido)}</td><td className={td}>{brl(v.valorCadastrado)}</td><td className={td}>{brl(v.comissao)}</td><td className={`${td} font-bold text-red-700`}>{negativo(v.saldoNegativo)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}

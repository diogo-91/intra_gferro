import React, { useMemo, useState } from 'react';
import { BadgeCheck, Banknote, Download, Receipt, TrendingUp } from 'lucide-react';
import { useCredix } from '../../credix/CredixContext';
import { dataBr, dinheiro, montarCsv, noPeriodo, type Pedido } from '../../credix/dados';
import { baixarArquivo } from './Modais';
import { botao, campo, Cartao, Indicador, Titulo } from './ui';

// Credix > Relatórios: receita, taxa de recebimento, vendas por dia e ranking de clientes do período.

const soma = (l: Pedido[], k: 'total' | 'net') => l.reduce((s, o) => s + o[k], 0);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const compacto = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`);

function maximoBonito(v: number) {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export const CredixRelatorios: React.FC = () => {
  const c = useCredix();
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const lista = useMemo(() => noPeriodo(c.pedidos, de, ate), [c.pedidos, de, ate]);
  const nome = (id: number | null) => (id == null ? 'Sem cliente' : c.nomeCliente(id) || 'Sem cliente');

  const bruta = soma(lista, 'total'), liquida = soma(lista, 'net');
  const pagos = lista.filter((o) => o.paid), naoPagos = lista.filter((o) => !o.paid);
  const valorPago = soma(pagos, 'total');
  const parcelaPaga = pct(pagos.length, lista.length);

  const porCliente = useMemo(() => {
    const m = new Map<number, { nome: string; qtde: number; total: number; liquido: number; pago: number }>();
    for (const o of lista) {
      const k = o.clientId ?? 0;
      const r = m.get(k) ?? { nome: nome(o.clientId), qtde: 0, total: 0, liquido: 0, pago: 0 };
      r.qtde++; r.total += o.total; r.liquido += o.net; if (o.paid) r.pago += o.total;
      m.set(k, r);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [lista, c.clientes]); // eslint-disable-line react-hooks/exhaustive-deps

  const barras = useMemo(() => {
    const mensal = new Set(lista.map((o) => o.launch)).size > 24;
    const grupos = new Map<string, { total: number; net: number; qtde: number }>();
    for (const o of lista) {
      const k = mensal ? o.launch.slice(0, 7) : o.launch;
      const g = grupos.get(k) ?? { total: 0, net: 0, qtde: 0 };
      g.total += o.total; g.net += o.net; g.qtde++;
      grupos.set(k, g);
    }
    const chaves = [...grupos.keys()].sort();
    return { chaves, grupos, max: maximoBonito(Math.max(0, ...chaves.map((k) => grupos.get(k)!.total))), rotulo: (k: string) => (mensal ? k.split('-').reverse().join('/') : dataBr(k).slice(0, 5)) };
  }, [lista]);

  const exportar = () => {
    if (!lista.length) return c.aviso('Não há pedidos no período para exportar');
    baixarArquivo('relatorio-pedidos.csv', montarCsv([
      ['Carteira', 'Cliente', 'Data de Lançamento', 'Data de Pagamento', 'Valor total do pedido', 'Valor líquido', 'Status de pagamento'],
      ...lista.map((o): (string | number)[] => [o.name, nome(o.clientId), dataBr(o.launch), dataBr(o.pay), o.total, o.net, o.paid ? 'Pago' : 'Não pago']),
    ]));
    c.aviso('Relatório exportado');
  };

  const top = porCliente.slice(0, 5), maiorTop = top[0]?.total || 1;
  const total = { qtde: lista.length, total: bruta, liquido: liquida, pago: valorPago };
  const raio = 15.915;

  return (
    <div className="space-y-4">
      <Titulo titulo="Relatórios" descricao="Visão do período escolhido."
        acoes={<>
          <label className="text-[11px] font-bold text-[#66635d]">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={`${campo} !mt-0.5`} /></label>
          <label className="text-[11px] font-bold text-[#66635d]">Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={`${campo} !mt-0.5`} /></label>
          <button type="button" className={botao.suave} onClick={() => { setDe(''); setAte(''); }}>Todo o período</button>
          <button type="button" className={botao.escuro} onClick={exportar}><Download className="h-4 w-4" aria-hidden="true" /> Exportar</button>
        </>} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador rotulo="Receita bruta" valor={dinheiro(bruta)} tom="verde" icone={<Banknote className="h-5 w-5" />} legenda={`${lista.length} pedido${lista.length === 1 ? '' : 's'} no período`} />
        <Indicador rotulo="Receita líquida" valor={dinheiro(liquida)} tom="roxo" icone={<Receipt className="h-5 w-5" />} legenda={`Descontos: ${dinheiro(bruta - liquida)}`} />
        <Indicador rotulo="Taxa de recebimento" valor={`${pct(valorPago, bruta)}%`} tom="azul" icone={<BadgeCheck className="h-5 w-5" />} legenda={`${dinheiro(valorPago)} recebidos`} />
        <Indicador rotulo="Ticket médio" valor={dinheiro(lista.length ? bruta / lista.length : 0)} tom="vermelho" icone={<TrendingUp className="h-5 w-5" />} legenda="por pedido" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Cartao className="p-4">
          <h2 className="text-sm font-bold">Vendas por {barras.chaves.length && barras.rotulo(barras.chaves[0]).length > 5 ? 'mês' : 'dia'}</h2>
          <p className="mb-3 text-[11px] text-[#66635d]"><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-yellow-400" />Total <span className="ml-2 mr-1 inline-block h-2 w-2 rounded-sm bg-[#141414]" />Líquido</p>
          {!lista.length ? <p className="py-10 text-center text-xs text-[#66635d]">Sem dados no período.</p> : (
            <div className="flex gap-2">
              <div className="flex h-48 flex-col justify-between text-right text-[10px] text-[#9a978f]" aria-hidden="true">{[1, 0.75, 0.5, 0.25, 0].map((f) => <span key={f}>{compacto(barras.max * f)}</span>)}</div>
              <div className="min-w-0 flex-1 overflow-x-auto">
                <div className="flex h-48 items-end gap-2 border-b border-l border-black/10 px-2" style={{ minWidth: `${barras.chaves.length * 2.75}rem` }}>
                  {barras.chaves.map((k) => {
                    const g = barras.grupos.get(k)!;
                    return (
                      <div key={k} className="flex h-full flex-1 flex-col items-center justify-end" title={`${barras.rotulo(k)} — ${g.qtde} pedido(s)\nTotal: ${dinheiro(g.total)}\nLíquido: ${dinheiro(g.net)}`}>
                        <div className="flex h-full w-full items-end justify-center gap-0.5"><b className="w-2.5 rounded-t bg-yellow-400" style={{ height: `${(g.total / barras.max) * 100}%` }} /><b className="w-2.5 rounded-t bg-[#141414]" style={{ height: `${(g.net / barras.max) * 100}%` }} /></div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2 px-2 pt-1" style={{ minWidth: `${barras.chaves.length * 2.75}rem` }}>{barras.chaves.map((k) => <small key={k} className="flex-1 text-center text-[10px] text-[#66635d]">{barras.rotulo(k)}</small>)}</div>
              </div>
            </div>
          )}
        </Cartao>

        <Cartao className="p-4">
          <h2 className="mb-3 text-sm font-bold">Status de pagamento</h2>
          <div className="flex items-center gap-4">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 42 42" role="img" aria-label={`${parcelaPaga}% dos pedidos pagos`} className="h-full w-full">
                {lista.length ? (
                  <>
                    <circle cx="21" cy="21" r={raio} fill="none" stroke="#12a150" strokeWidth="5" strokeDasharray={`${parcelaPaga} ${100 - parcelaPaga}`} strokeDashoffset="25" />
                    <circle cx="21" cy="21" r={raio} fill="none" stroke="#e5383b" strokeWidth="5" strokeDasharray={`${100 - parcelaPaga} ${parcelaPaga}`} strokeDashoffset={25 - parcelaPaga} />
                  </>
                ) : <circle cx="21" cy="21" r={raio} fill="none" stroke="#e3e9f3" strokeWidth="5" />}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center"><strong className="text-lg">{parcelaPaga}%</strong><span className="text-[10px] text-[#66635d]">pagos</span></div>
            </div>
            <ul className="space-y-2 text-xs">
              <li><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#12a150]" /><strong>Pago</strong><br /><span className="text-[#66635d]">{pagos.length} pedido{pagos.length === 1 ? '' : 's'} · {dinheiro(valorPago)}</span></li>
              <li><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#e5383b]" /><strong>Não pago</strong><br /><span className="text-[#66635d]">{naoPagos.length} pedido{naoPagos.length === 1 ? '' : 's'} · {dinheiro(soma(naoPagos, 'total'))}</span></li>
            </ul>
          </div>
        </Cartao>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
        <Cartao className="p-4">
          <h2 className="mb-3 text-sm font-bold">Top clientes</h2>
          {top.length ? (
            <div className="space-y-3">
              {top.map((r, i) => (
                <div key={r.nome + i}>
                  <div className="flex justify-between gap-2 text-xs"><span className="truncate"><em className="mr-1.5 not-italic text-[#9a978f]">{i + 1}</em>{r.nome}</span><strong className="tabular-nums">{dinheiro(r.total)}</strong></div>
                  <div className="mt-1 h-1.5 rounded-full bg-[#e8e6e1]"><div className="h-full rounded-full bg-yellow-400" style={{ width: `${(r.total / maiorTop) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <p className="py-6 text-center text-xs text-[#66635d]">Sem dados no período.</p>}
        </Cartao>

        <Cartao className="overflow-hidden">
          <h2 className="p-4 pb-2 text-sm font-bold">Resumo por cliente</h2>
          {porCliente.length === 0 ? <p className="px-4 pb-6 text-center text-xs text-[#66635d]">Sem dados no período.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-[#f3f2ef] text-left"><tr>{['Cliente', 'Pedidos', 'Valor total', 'Valor líquido', '% pago'].map((t) => <th key={t} className="px-3 py-2 font-bold">{t}</th>)}</tr></thead>
                <tbody>
                  {porCliente.map((r, i) => (
                    <tr key={r.nome + i} className="border-t border-black/[0.06]">
                      <td className="px-3 py-2">{r.nome}</td><td className="px-3 py-2">{r.qtde}</td><td className="px-3 py-2">{dinheiro(r.total)}</td><td className="px-3 py-2">{dinheiro(r.liquido)}</td>
                      <td className="px-3 py-2"><span className="mr-2 inline-block h-1.5 w-12 overflow-hidden rounded-full bg-[#e8e6e1] align-middle"><i className="block h-full bg-emerald-500" style={{ width: `${pct(r.pago, r.total)}%` }} /></span>{pct(r.pago, r.total)}%</td>
                    </tr>
                  ))}
                  <tr className="border-t border-black/20 bg-[#f3f2ef] font-bold"><td className="px-3 py-2">Total</td><td className="px-3 py-2">{total.qtde}</td><td className="px-3 py-2">{dinheiro(total.total)}</td><td className="px-3 py-2">{dinheiro(total.liquido)}</td><td className="px-3 py-2">{pct(total.pago, total.total)}%</td></tr>
                </tbody>
              </table>
            </div>
          )}
        </Cartao>
      </div>
    </div>
  );
};

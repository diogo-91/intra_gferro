import React, { useEffect, useRef, useState } from 'react';
import { Loader2, SendHorizontal, Sparkles, Trash2, X } from 'lucide-react';

// Programação PCP > Assistente: conversa com o Grok, que consulta e simula a programação pelo serviço de pedidos.
// Ele não grava nada: as mudanças continuam sendo feitas pelo PCP na tabela do dia.

interface Mensagem { role: 'user' | 'assistant' | 'erro'; content: string }
interface Estado { pronto: boolean; motivo: string | null; restanteHoje: number }

const SUGESTOES = [
  'Onde tem folga de capacidade nas próximas semanas?',
  'Quais pedidos vão carregar depois do prazo?',
  'Resuma o dia que está aberto: material e pontos de atenção.',
];
const ENDERECO = '/api/dashboard/programacao/assistente';
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function chamar(caminho: string, corpo?: unknown) {
  const resposta = await fetch(caminho, {
    credentials: 'include', cache: 'no-store',
    ...(corpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }),
  });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || !dados) throw Object.assign(new Error(dados?.error || `Erro ${resposta.status}.`), { status: resposta.status });
  return dados;
}

const negrito = (texto: string) => texto.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t));
const celulas = (linha: string) => linha.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** Texto da IA (parágrafos, listas, tabelas e negrito) como elementos, sem HTML solto. */
export function Resposta({ texto }: { texto: string }) {
  const blocos: React.ReactNode[] = [];
  const linhas = texto.split('\n');
  for (let i = 0; i < linhas.length; ) {
    if (/^\s*\|.*\|\s*$/.test(linhas[i])) {
      const tabela: string[][] = [];
      for (; i < linhas.length && /^\s*\|.*\|\s*$/.test(linhas[i]); i++) {
        if (!/^[\s|:-]+$/.test(linhas[i])) tabela.push(celulas(linhas[i]));
      }
      const [cabecalho, ...corpo] = tabela;
      blocos.push(
        <div key={i} className="overflow-x-auto rounded-lg ring-1 ring-black/[0.08]">
          <table className="w-full text-[11px] tabular-nums">
            <thead className="bg-[#f3f2ef] text-left"><tr>{cabecalho?.map((c, k) => <th key={k} className="px-2 py-1 font-bold">{negrito(c)}</th>)}</tr></thead>
            <tbody>{corpo.map((l, j) => <tr key={j} className="border-t border-black/[0.06]">{l.map((c, k) => <td key={k} className="px-2 py-1 align-top first:whitespace-nowrap">{negrito(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if (/^\s*([-*]|\d+\.)\s+/.test(linhas[i])) {
      const itens: string[] = [];
      const numerada = /^\s*\d+\./.test(linhas[i]);
      for (; i < linhas.length && /^\s*([-*]|\d+\.)\s+/.test(linhas[i]); i++) itens.push(linhas[i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      const Lista = numerada ? 'ol' : 'ul';
      blocos.push(<Lista key={i} className={`space-y-0.5 pl-4 ${numerada ? 'list-decimal' : 'list-disc'}`}>{itens.map((t, k) => <li key={k}>{negrito(t)}</li>)}</Lista>);
    } else {
      const titulo = /^\s*#{1,6}\s+(.*)$/.exec(linhas[i]);
      if (linhas[i].trim()) blocos.push(<p key={i} className={titulo ? 'font-bold' : undefined}>{negrito(titulo ? titulo[1] : linhas[i])}</p>);
      i++;
    }
  }
  return <div className="space-y-2">{blocos}</div>;
}

export const ProgramacaoAssistente: React.FC<{ contexto: string }> = ({ contexto }) => {
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState('');
  const [segundos, setSegundos] = useState<number | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const naTela = useRef(true);
  const fim = useRef<HTMLDivElement>(null);
  const ocupado = segundos !== null;

  useEffect(() => {
    naTela.current = true;
    return () => { naTela.current = false; };
  }, []);
  useEffect(() => {
    if (aberto) chamar(ENDERECO).then(setEstado).catch((e) => setEstado({ pronto: false, motivo: e.message, restanteHoje: 0 }));
  }, [aberto]);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [mensagens, aberto, ocupado]);

  /** A resposta é preparada no servidor; a tela pergunta o andamento e aguenta falhas passageiras de rede. */
  const acompanhar = async (id: string) => {
    const inicio = Date.now();
    let falhas = 0;
    while (naTela.current && Date.now() - inicio < 11 * 60_000) {
      await espera(2500);
      setSegundos(Math.round((Date.now() - inicio) / 1000));
      let r: any;
      try {
        r = await chamar(`${ENDERECO}/${id}`);
      } catch (e: any) {
        if (e.status === 404 || e.status === 403 || ++falhas >= 8) throw e;
        continue;
      }
      falhas = 0;
      if (r.situacao === 'pronto') return r;
      if (r.situacao === 'erro') throw new Error(r.erro || 'O assistente não conseguiu responder.');
    }
    throw new Error('A resposta está demorando demais. Divida a pergunta em partes menores e envie de novo.');
  };

  const enviar = async (pergunta: string) => {
    const limpa = pergunta.trim();
    if (!limpa || ocupado) return;
    const historico = [...mensagens, { role: 'user' as const, content: limpa }];
    setMensagens(historico);
    setTexto('');
    setSegundos(0);
    try {
      const conversa = historico.filter((m) => m.role !== 'erro').slice(-20).map(({ role, content }) => ({ role, content: content.slice(0, 3800) }));
      conversa[conversa.length - 1].content += `\n\n[Aberto na tela: ${contexto}]`;
      const { id } = await chamar(ENDERECO, { mensagens: conversa });
      const r = await acompanhar(id);
      if (!naTela.current) return;
      setMensagens([...historico, { role: 'assistant', content: r.resposta }]);
      setEstado((e) => (e ? { ...e, restanteHoje: r.restanteHoje } : e));
    } catch (e: any) {
      if (naTela.current) setMensagens([...historico, { role: 'erro', content: e?.message || 'Não foi possível falar com o assistente.' }]);
    } finally {
      if (naTela.current) setSegundos(null);
    }
  };

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-[#141414] px-4 py-3 text-xs font-bold text-white shadow-lg transition-transform duration-150 ease-out hover:bg-[#2b2b2b] active:scale-[0.97] print:hidden">
        <Sparkles className="h-4 w-4 text-yellow-400" aria-hidden="true" /> Assistente PCP
        {ocupado && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      </button>
    );
  }

  return (
    <aside role="dialog" aria-label="Assistente PCP" onKeyDown={(e) => e.key === 'Escape' && setAberto(false)}
      className="fixed bottom-4 right-4 z-40 flex h-[min(680px,calc(100dvh-2rem))] w-[min(480px,calc(100vw-2rem))] origin-bottom-right flex-col overflow-hidden rounded-2xl bg-white text-[#141414] shadow-2xl ring-1 ring-black/10 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-95 starting:opacity-0 print:hidden">
      <header className="flex items-center gap-2 bg-[#141414] px-4 py-3 text-white">
        <Sparkles className="h-4 w-4 text-yellow-400" aria-hidden="true" />
        <div className="flex-1">
          <h2 className="text-sm font-bold leading-tight">Assistente PCP</h2>
          <p className="text-[10px] text-neutral-400">Grok · consulta e simula, não grava{estado?.pronto ? ` · ${estado.restanteHoje} perguntas restantes hoje` : ''}</p>
        </div>
        {mensagens.length > 0 && !ocupado && (
          <button type="button" onClick={() => setMensagens([])} aria-label="Limpar a conversa" title="Limpar a conversa" className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white active:scale-[0.97]"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
        )}
        <button type="button" onClick={() => setAberto(false)} aria-label="Fechar o assistente" className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white active:scale-[0.97]"><X className="h-4 w-4" aria-hidden="true" /></button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-xs leading-relaxed" aria-live="polite">
        {estado && !estado.pronto && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-800">{estado.motivo}</p>}
        {!mensagens.length && (
          <div className="space-y-2">
            <p className="text-[#66635d]">Pergunte sobre a programação: folgas, atrasos, o material de um dia, ou peça para simular uma troca antes de mexer.</p>
            {SUGESTOES.map((s) => (
              <button key={s} type="button" onClick={() => void enviar(s)} className="block w-full rounded-xl bg-[#f3f2ef] px-3 py-2 text-left font-semibold transition-transform duration-150 hover:bg-[#ebe9e4] active:scale-[0.98]">{s}</button>
            ))}
          </div>
        )}
        {mensagens.map((m, i) => (m.role === 'user'
          ? <p key={i} className="ml-8 whitespace-pre-wrap rounded-2xl rounded-br-md bg-yellow-400 px-3 py-2 font-semibold">{m.content}</p>
          : m.role === 'erro'
            ? <p key={i} role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-800">{m.content}</p>
            : <div key={i} className="rounded-2xl rounded-bl-md bg-[#f9f9f8] px-3 py-2 ring-1 ring-black/[0.06]"><Resposta texto={m.content} /></div>))}
        {ocupado && (
          <p className="flex items-center gap-2 text-[#66635d]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Consultando a programação… {segundos} s{segundos! > 45 ? ' (perguntas complexas levam alguns minutos)' : ''}
          </p>
        )}
        <div ref={fim} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void enviar(texto); }} className="flex items-end gap-2 border-t border-black/[0.08] p-3">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={3800} autoFocus aria-label="Pergunta ao assistente" placeholder="Ex.: se eu passar o PD 02672 para sexta, cabe?"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(texto); } }}
          className="flex-1 resize-none rounded-xl bg-[#f3f2ef] px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-yellow-400" />
        <button type="submit" disabled={ocupado || !texto.trim()} aria-label="Enviar" className="rounded-xl bg-[#141414] p-2.5 text-yellow-400 transition-transform duration-150 active:scale-[0.97] disabled:opacity-40"><SendHorizontal className="h-4 w-4" aria-hidden="true" /></button>
      </form>
    </aside>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bot, Loader2, Play } from 'lucide-react';
import { Resposta } from './ProgramacaoAssistente';
import { ProgramacaoRolagem } from './ProgramacaoRolagem';

// Programação PCP > Agente IA: o Grok trabalha sozinho no serviço de pedidos, escolhendo o dia dos pedidos que esperam
// vaga. Aqui o PCP liga, desliga e acompanha o que ele fez.

interface Encaixe { numero: number; codigo: string; cliente: string; prazo: string | null; dia: string; carrega: string; motivo: string }
interface Rodada { id: number; em: string; motivo: string; resumo: string | null; erro: string | null; encaixes: Encaixe[] }
interface Agente { ligado: boolean; alteradoEm: string | null; alteradoPor: string; pronto: boolean; motivo: string | null; rodando: boolean; ultimaVerificacao: string | null; resultado?: string | null; semanasGravadas?: string[]; rodadas: Rodada[] }

const ENDERECO = '/api/dashboard/programacao/agente';
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dia = (data: string | null) => (data ? data.split('-').reverse().slice(0, 2).join('/') : '—');

export const ProgramacaoAgente: React.FC<{ aoMudar: () => void }> = ({ aoMudar }) => {
  const [agente, setAgente] = useState<Agente | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const rodava = useRef(false);
  const mudar = useRef(aoMudar);
  mudar.current = aoMudar;

  const chamar = useCallback(async (acao?: 'ligar' | 'desligar' | 'rodar') => {
    try {
      const resposta = await fetch(ENDERECO, {
        credentials: 'include', cache: 'no-store',
        ...(acao ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao }) } : {}),
      });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok || !corpo) throw new Error(corpo?.error || 'Não foi possível falar com o agente.');
      setAgente(corpo);
      setErro('');
      // Acabou uma varredura (ou desligou): a programação das outras abas precisa ser lida de novo.
      if ((rodava.current && !corpo.rodando) || acao === 'desligar') mudar.current();
      rodava.current = corpo.rodando;
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível falar com o agente.');
    }
  }, []);

  useEffect(() => { void chamar(); }, [chamar]);
  useEffect(() => {
    const repete = setInterval(() => void chamar(), agente?.rodando ? 4000 : 60_000);
    return () => clearInterval(repete);
  }, [agente?.rodando, chamar]);

  const comandar = async (acao: 'ligar' | 'desligar' | 'rodar') => {
    setEnviando(true);
    await chamar(acao);
    setEnviando(false);
  };

  return (
    <div className="space-y-4">
      <ProgramacaoRolagem aoMudar={aoMudar} />
      <section className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
        <div className="flex flex-wrap items-center gap-4">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${agente?.ligado ? 'bg-yellow-400' : 'bg-[#f3f2ef] text-[#9a978f]'}`}><Bot className="h-6 w-6" aria-hidden="true" /></span>
          <div className="min-w-[220px] flex-1">
            <h2 className="text-base font-bold">Agente automático {agente ? (agente.ligado ? 'ligado' : 'desligado') : ''}</h2>
            <p className="text-xs text-[#66635d]">
              {agente?.rodando ? 'Varrendo e encaixando agora…'
                : agente?.ultimaVerificacao ? `Última varredura: ${quando(agente.ultimaVerificacao)}.` : 'Ainda não fez a primeira varredura.'}
              {agente?.alteradoEm ? ` ${agente.ligado ? 'Ligado' : 'Desligado'} por ${agente.alteradoPor || 'alguém'} em ${quando(agente.alteradoEm)}.` : ''}
            </p>
          </div>
          <button type="button" onClick={() => void comandar('rodar')} disabled={!agente?.ligado || !agente.pronto || agente.rodando || enviando} className="inline-flex items-center gap-1.5 rounded-lg bg-[#141414] px-3 py-2 text-xs font-bold text-white transition active:scale-[0.97] disabled:opacity-40">
            {agente?.rodando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />} Rodar agora
          </button>
          <button type="button" role="switch" aria-checked={Boolean(agente?.ligado)} aria-label="Agente automático" onClick={() => void comandar(agente?.ligado ? 'desligar' : 'ligar')} disabled={!agente || enviando}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-40 ${agente?.ligado ? 'bg-yellow-400' : 'bg-[#d6d4ce]'}`}>
            <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-150 ease-out ${agente?.ligado ? 'translate-x-5' : ''}`} />
          </button>
        </div>
        {agente?.resultado && !agente.rodando && (
          <p role="status" className="mt-3 rounded-xl bg-[#f3f2ef] px-3 py-2 text-xs font-semibold">{agente.resultado}</p>
        )}
        {Boolean(agente?.semanasGravadas?.length) && (
          <p className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Semanas gravadas pelo PCP, onde o agente não encaixa nada: <b>{agente!.semanasGravadas!.map(dia).join(', ')}</b> (data da segunda-feira).</span>
          </p>
        )}
        <p className="mt-3 border-t border-black/[0.06] pt-3 text-xs text-[#66635d]">
          Depois de cada atualização do Nomus ele escolhe o dia dos pedidos que esperam vaga, pensando em prazo, capacidade, rota e cor.
          Só preenche vaga: não muda quem já está programado, não mexe em semana gravada, não usa dia que já foi para o corte e não passa da capacidade.
        </p>
        {(erro || (agente && !agente.pronto)) && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {erro || agente?.motivo}
          </p>
        )}
      </section>

      {agente && !agente.rodadas.length && (
        <p className="rounded-2xl bg-white p-5 text-center text-xs text-[#66635d] ring-1 ring-black/[0.06]">Nada para mostrar ainda. O histórico aparece quando houver pedido esperando vaga.</p>
      )}

      {agente?.rodadas.map((r) => (
        <article key={r.id} className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
          <header className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-bold">{quando(r.em)}</h3>
            <span className="text-[11px] text-[#9a978f]">{r.motivo}</span>
            <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-bold ${r.erro ? 'bg-red-100 text-red-800' : 'bg-[#f3f2ef]'}`}>
              {r.erro ? 'falhou' : `${r.encaixes.length} ${r.encaixes.length === 1 ? 'pedido encaixado' : 'pedidos encaixados'}`}
            </span>
          </header>
          {r.erro && <p className="mt-2 text-xs text-red-800">{r.erro} Os pedidos entraram pela fila normal.</p>}
          {r.resumo && <div className="mt-2 text-xs leading-relaxed text-[#33322f]"><Resposta texto={r.resumo} /></div>}
          {r.encaixes.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-lg ring-1 ring-black/[0.08]">
              <table className="w-full text-[11px] tabular-nums">
                <thead className="bg-[#f3f2ef] text-left"><tr>{['Pedido', 'Cliente', 'Produção', 'Carrega', 'Prazo', 'Por quê'].map((c) => <th key={c} className="px-2 py-1 font-bold">{c}</th>)}</tr></thead>
                <tbody>
                  {r.encaixes.map((e) => (
                    <tr key={e.numero} className="border-t border-black/[0.06] align-top">
                      <td className="whitespace-nowrap px-2 py-1 font-bold">{e.codigo}</td>
                      <td className="px-2 py-1">{e.cliente}</td>
                      <td className="px-2 py-1">{dia(e.dia)}</td>
                      <td className="px-2 py-1">{dia(e.carrega)}</td>
                      <td className={`px-2 py-1 ${e.prazo && e.carrega > e.prazo ? 'font-bold text-red-700' : ''}`}>{dia(e.prazo)}</td>
                      <td className="px-2 py-1">{e.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      ))}
    </div>
  );
};

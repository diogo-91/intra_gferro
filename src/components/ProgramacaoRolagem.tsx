import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, Eye, Loader2, Play } from 'lucide-react';

// Programação PCP > Agente IA: rolagem automática. O pedido que o dia terminou sem entrar em produção vai para o próximo
// dia aberto e o que já estava nele desce para o seguinte; depois a fila sobe para as folgas. Aqui o PCP confere, liga e
// acompanha.

interface Movimento { numero: number; codigo?: string; cliente?: string; de: string[]; para: string | null; motivo: 'atrasado' | 'empurrado' | 'puxado' }
interface Rodada { id: number; em: string; motivo: string; resumo: string | null; movimentos: Movimento[] }
interface Simulacao { desde: string; resumo: string; movimentos: Movimento[]; ignorados: number[] }
interface Rolagem { ligada: boolean; desde: string | null; alteradoEm: string | null; alteradoPor: string; rodando: boolean; ultimaVerificacao: string | null; resultado?: string | null; rodadas: Rodada[]; simulacao?: Simulacao }
type Acao = 'ligar' | 'desligar' | 'rodar' | 'simular';

const ENDERECO = '/api/dashboard/programacao/rolagem';
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dia = (data: string | null) => (data ? data.split('-').reverse().slice(0, 2).join('/') : '—');

const Tabela: React.FC<{ movimentos: Movimento[] }> = ({ movimentos }) => (
  <div className="overflow-x-auto rounded-lg ring-1 ring-black/[0.08]">
    <table className="w-full text-[11px] tabular-nums">
      <thead className="bg-[#f3f2ef] text-left"><tr>{['Pedido', 'Cliente', 'Estava em', 'Vai para'].map((c) => <th key={c} className="px-2 py-1 font-bold">{c}</th>)}</tr></thead>
      <tbody>
        {movimentos.map((m) => (
          <tr key={m.numero} className="border-t border-black/[0.06] align-top">
            <td className="whitespace-nowrap px-2 py-1 font-bold">{m.codigo ?? m.numero}</td>
            <td className="px-2 py-1">{m.cliente ?? ''}</td>
            <td className="px-2 py-1">{m.de.map(dia).join(', ')}</td>
            <td className={`px-2 py-1 ${m.para ? '' : 'font-bold text-amber-800'}`}>{m.para ? dia(m.para) : 'sem dia (volta para a fila)'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Os que ficaram atrasados aparecem sempre; os empurrados e os puxados (podem ser muitos) ficam dobrados. */
const Movimentos: React.FC<{ movimentos: Movimento[] }> = ({ movimentos }) => {
  const atrasados = movimentos.filter((m) => m.motivo === 'atrasado');
  const empurrados = movimentos.filter((m) => m.motivo === 'empurrado');
  const puxados = movimentos.filter((m) => m.motivo === 'puxado');
  return (
    <div className="mt-3 space-y-2">
      {atrasados.length > 0 && (<><p className="text-[11px] font-bold">Não ficaram prontos ({atrasados.length})</p><Tabela movimentos={atrasados} /></>)}
      {empurrados.length > 0 && (
        <details className="rounded-lg bg-[#f3f2ef] px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-bold">Desceram para abrir espaço ({empurrados.length})</summary>
          <div className="mt-2"><Tabela movimentos={empurrados} /></div>
        </details>
      )}
      {puxados.length > 0 && (
        <details className="rounded-lg bg-[#f3f2ef] px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-bold">Puxados para dias com folga ({puxados.length})</summary>
          <div className="mt-2"><Tabela movimentos={puxados} /></div>
        </details>
      )}
    </div>
  );
};

export const ProgramacaoRolagem: React.FC<{ aoMudar: () => void }> = ({ aoMudar }) => {
  const [rolagem, setRolagem] = useState<Rolagem | null>(null);
  const [simulacao, setSimulacao] = useState<Simulacao | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState<Acao | null>(null);
  const ultima = useRef<string | null>(null);
  const mudar = useRef(aoMudar);
  mudar.current = aoMudar;

  const chamar = useCallback(async (acao?: Acao) => {
    try {
      const resposta = await fetch(ENDERECO, {
        credentials: 'include', cache: 'no-store',
        ...(acao ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao }) } : {}),
      });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok || !corpo) throw new Error(corpo?.error || 'Não foi possível falar com a rolagem.');
      const { simulacao: sim, ...estado } = corpo as Rolagem;
      setRolagem(estado);
      if (acao === 'simular') setSimulacao(sim ?? null);
      else if (acao) setSimulacao(null);
      setErro('');
      // Uma rodada nova mexeu nos dias: a programação das outras abas precisa ser lida de novo.
      const id = String(estado.rodadas[0]?.id ?? '');
      if (ultima.current !== null && id !== ultima.current) mudar.current();
      ultima.current = id;
    } catch (e: any) {
      setErro(e?.message || 'Não foi possível falar com a rolagem.');
    }
  }, []);

  useEffect(() => { void chamar(); }, [chamar]);
  useEffect(() => {
    const repete = setInterval(() => void chamar(), 60_000);
    return () => clearInterval(repete);
  }, [chamar]);

  const comandar = async (acao: Acao) => {
    setEnviando(acao);
    await chamar(acao);
    setEnviando(null);
  };
  const ocupado = enviando !== null;

  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-black/[0.06]">
      <div className="flex flex-wrap items-center gap-4">
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${rolagem?.ligada ? 'bg-yellow-400' : 'bg-[#f3f2ef] text-[#9a978f]'}`}><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
        <div className="min-w-[220px] flex-1">
          <h2 className="text-base font-bold">Rolagem automática {rolagem ? (rolagem.ligada ? 'ligada' : 'desligada') : ''}</h2>
          <p className="text-xs text-[#66635d]">
            {rolagem?.ultimaVerificacao ? `Última conferência: ${quando(rolagem.ultimaVerificacao)}.` : 'Ainda não conferiu nada.'}
            {rolagem?.alteradoEm ? ` ${rolagem.ligada ? 'Ligada' : 'Desligada'} por ${rolagem.alteradoPor || 'alguém'} em ${quando(rolagem.alteradoEm)}.` : ''}
            {rolagem?.ligada && rolagem.desde ? ` Vale para os dias a partir de ${dia(rolagem.desde)}.` : ''}
          </p>
        </div>
        <button type="button" onClick={() => void comandar('simular')} disabled={ocupado} className="inline-flex items-center gap-1.5 rounded-lg bg-[#f3f2ef] px-3 py-2 text-xs font-bold transition active:scale-[0.97] disabled:opacity-40">
          {enviando === 'simular' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />} Ver o que seria movido
        </button>
        <button type="button" onClick={() => void comandar('rodar')} disabled={!rolagem?.ligada || ocupado} className="inline-flex items-center gap-1.5 rounded-lg bg-[#141414] px-3 py-2 text-xs font-bold text-white transition active:scale-[0.97] disabled:opacity-40">
          {enviando === 'rodar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />} Rodar agora
        </button>
        <button type="button" role="switch" aria-checked={Boolean(rolagem?.ligada)} aria-label="Rolagem automática" onClick={() => void comandar(rolagem?.ligada ? 'desligar' : 'ligar')} disabled={!rolagem || ocupado}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-150 disabled:opacity-40 ${rolagem?.ligada ? 'bg-yellow-400' : 'bg-[#d6d4ce]'}`}>
          <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-150 ease-out ${rolagem?.ligada ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      {rolagem?.resultado && <p role="status" className="mt-3 rounded-xl bg-[#f3f2ef] px-3 py-2 text-xs font-semibold">{rolagem.resultado}</p>}
      {simulacao && (
        <div className="mt-3 rounded-xl border border-black/[0.08] p-3">
          <p className="text-xs font-bold">Se rodasse agora (nada foi gravado): <span className="font-normal">{simulacao.resumo}</span></p>
          {simulacao.movimentos.length > 0 && <Movimentos movimentos={simulacao.movimentos} />}
        </div>
      )}
      <p className="mt-3 border-t border-black/[0.06] pt-3 text-xs text-[#66635d]">
        O pedido de um dia que passou sem ficar pronto (o Apontamento não mostra todas as ordens dele na expedição) vai para o próximo dia útil, na frente do dia, e o que já estava lá desce
        para o dia útil seguinte, e assim por diante. Depois, a fila sobe para os dias com folga que ainda não foram para o corte: cada pedido, na ordem, vai
        para o primeiro dia em que cabe; o que não cabe fica onde está, e um menor que vem depois pode ocupar o espaço. Nenhum dia passa da capacidade.
        Quem já está pronto não é mexido, e o pedido dividido em dias fica para o PCP transferir à mão. Se o Apontamento não responde, nada é movido.
      </p>
      {erro && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
        </p>
      )}

      {rolagem?.rodadas.map((r) => (
        <article key={r.id} className="mt-3 rounded-xl border border-black/[0.08] p-3">
          <header className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-bold">{quando(r.em)}</h3>
            <span className="text-[11px] text-[#9a978f]">{r.motivo}</span>
            <span className="ml-auto rounded-full bg-[#f3f2ef] px-2.5 py-0.5 text-[11px] font-bold">{r.movimentos.length} {r.movimentos.length === 1 ? 'pedido mudou de dia' : 'pedidos mudaram de dia'}</span>
          </header>
          {r.resumo && <p className="mt-2 text-xs leading-relaxed text-[#33322f]">{r.resumo}</p>}
          <Movimentos movimentos={r.movimentos} />
        </article>
      ))}
    </section>
  );
};

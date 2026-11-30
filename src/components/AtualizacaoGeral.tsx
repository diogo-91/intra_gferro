import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Loader2, RefreshCw } from 'lucide-react';
import type { RespostaAtualizacaoGeral } from '../atualizacaoGeral';

// Botão "Atualizar tudo" do topo: pede ao servidor a releitura de todas as áreas e mostra o andamento. Pode fechar o painel
// (ou a página): a atualização continua no servidor.

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

export const AtualizacaoGeral: React.FC<{ onMostrarDadosNovos: () => void }> = ({ onMostrarDadosNovos }) => {
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<RespostaAtualizacaoGeral | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  const consultar = useCallback(async (metodo: 'GET' | 'POST' = 'GET') => {
    try {
      const resposta = await fetch('/api/atualizacao-geral', { method: metodo });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok || !corpo || !Array.isArray(corpo.areas)) throw new Error(corpo?.error || 'Não foi possível falar com o servidor.');
      setEstado(corpo);
      setErro('');
    } catch (e: any) {
      setErro(e.message);
    }
  }, []);

  const rodando = !!estado?.rodando;
  // Enquanto roda, acompanha a cada poucos segundos (mesmo com o painel fechado, para o ícone parar de girar na hora certa).
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(() => void consultar(), 4_000);
    return () => clearInterval(t);
  }, [rodando, consultar]);
  useEffect(() => { void consultar(); }, [consultar]);
  useEffect(() => { if (aberto) void consultar(); }, [aberto, consultar]);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', fechar);
    document.addEventListener('keydown', fechar);
    return () => { document.removeEventListener('mousedown', fechar); document.removeEventListener('keydown', fechar); };
  }, [aberto]);

  const iniciar = async () => {
    setEnviando(true);
    await consultar('POST');
    setEnviando(false);
  };

  const prontas = estado?.areas.filter((a) => a.situacao === 'ok' || a.situacao === 'erro').length ?? 0;
  const comErro = estado?.areas.filter((a) => a.situacao === 'erro').length ?? 0;

  return (
    <div className="relative" ref={caixa}>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        aria-label="Atualizar tudo"
        title="Atualizar tudo"
        className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-white/10 bg-neutral-900 px-2.5 py-2 text-xs font-bold text-neutral-300 transition-colors hover:border-yellow-400 hover:text-yellow-400 sm:px-3.5"
      >
        <RefreshCw className={`h-4 w-4 ${rodando ? 'animate-spin text-yellow-400' : ''}`} aria-hidden="true" />
        <span className="hidden lg:inline">{rodando ? `Atualizando ${prontas}/${estado?.areas.length}` : 'Atualizar tudo'}</span>
      </button>

      {aberto && (
        <div className="fixed left-3 right-3 top-16 z-50 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#111111] shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-3 sm:w-96" role="dialog" aria-label="Atualização geral">
          <div className="border-b border-white/10 bg-[#0A0A0A] p-4">
            <p className="text-xs font-bold text-white">Atualização geral</p>
            <p className="mt-1 text-[11px] leading-snug text-neutral-400">
              Relê no Nomus e nas outras fontes tudo o que a intranet mostra. Leva alguns minutos; você pode continuar usando e fechar este painel.
            </p>
          </div>

          <ul className="max-h-72 divide-y divide-white/5 overflow-y-auto" aria-live="polite">
            {estado?.areas.map((area) => (
              <li key={area.id} className="flex items-start gap-2.5 px-4 py-2.5">
                {area.situacao === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-label="atualizada" />
                  : area.situacao === 'erro' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-label="falhou" />
                  : area.situacao === 'atualizando' ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-yellow-400" aria-label="atualizando" />
                  : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600" aria-label="aguardando" />}
                <span className="min-w-0 flex-1 text-xs text-neutral-200">
                  {area.nome}
                  {area.mensagem && <span className="block text-[11px] text-red-300">{area.mensagem}</span>}
                </span>
                {area.terminadaEm && <span className="text-[10px] text-neutral-500">{hora(area.terminadaEm)}</span>}
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-white/10 p-3">
            {erro && <p role="alert" className="text-[11px] text-red-300">{erro}</p>}
            {estado?.terminadaEm && !rodando && (
              <p className="text-[11px] text-neutral-400">
                Terminou às {hora(estado.terminadaEm)}{estado.por ? ` (pedida por ${estado.por})` : ''}{comErro > 0 ? ` · ${comErro} com falha: valem os dados anteriores dessas áreas` : ' · tudo atualizado'}.
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => void iniciar()} disabled={rodando || enviando || !!estado?.podeIniciarEm} className="flex-1 rounded-xl bg-yellow-400 py-2 text-xs font-bold text-black transition-colors hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-40">
                {rodando ? `Atualizando… ${prontas} de ${estado?.areas.length}` : estado?.podeIniciarEm ? `Disponível às ${hora(estado.podeIniciarEm)}` : 'Atualizar agora'}
              </button>
              {estado?.terminadaEm && !rodando && (
                <button type="button" onClick={() => { setAberto(false); onMostrarDadosNovos(); }} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-bold text-neutral-300 hover:border-yellow-400 hover:text-yellow-400">
                  Recarregar a tela
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

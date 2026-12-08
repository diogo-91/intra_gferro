import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { SETORES, type RegrasProgramacao, type SetorId } from '../programacaoProducao';

// Dashboard > Programação > Regras: o PCP altera os limites que o agente usa para montar as semanas.

type Campos = Record<string, string>;

const paraTexto = (v: number) => String(v).replace('.', ',');
// Aceita "1.200" e "1.200,5" (milhar) e também "6.49" (ponto usado como vírgula).
const paraNumero = (texto: string) => {
  const t = texto.trim();
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
};
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function camposDe(r: RegrasProgramacao): Campos {
  return {
    bobinaKgPorSemana: paraTexto(r.bobinaKgPorSemana),
    maximoAntigos: paraTexto(Math.round(r.maximoAntigos * 100)),
    minimoComRecebivel: paraTexto(Math.round(r.minimoComRecebivel * 100)),
    margemDeMaterial: paraTexto(Math.round(r.margemDeMaterial * 100)),
    precoDiesel: paraTexto(r.precoDiesel),
    kmPorLitro: paraTexto(r.kmPorLitro),
    dataDeCorte: r.dataDeCorte,
    ...Object.fromEntries(SETORES.map((s) => [`cap_${s.id}`, paraTexto(r.capacidade[s.id])])),
  };
}

export const ProgramacaoRegras: React.FC<{
  regras: RegrasProgramacao & { alteradoEm: string | null; alteradoPor: string };
  padrao: RegrasProgramacao;
  aoFechar: () => void;
  aoGravar: (regras: RegrasProgramacao | null) => Promise<string>; // null = voltar ao padrão; devolve a mensagem de erro ou ''
}> = ({ regras, padrao, aoFechar, aoGravar }) => {
  const [campos, setCampos] = useState<Campos>(() => camposDe(regras));
  const [feriados, setFeriados] = useState<string[]>(regras.feriados);
  const [novoFeriado, setNovoFeriado] = useState('');
  const [erro, setErro] = useState('');
  const [gravando, setGravando] = useState(false);

  const campo = (id: string, rotulo: string, sufixo = '') => (
    <label className="block text-xs font-semibold text-[#66635d]">
      {rotulo}
      <span className="mt-1 flex items-center rounded-lg border border-neutral-200 bg-white focus-within:border-[#141414]">
        <input
          inputMode="decimal"
          value={campos[id]}
          onChange={(e) => setCampos((c) => ({ ...c, [id]: e.target.value }))}
          className="w-full min-w-0 rounded-lg px-3 py-2 text-sm font-semibold text-[#141414] outline-none"
        />
        {sufixo && <span className="shrink-0 pr-3 text-xs text-[#9a978f]">{sufixo}</span>}
      </span>
    </label>
  );

  const enviar = async (r: RegrasProgramacao | null) => {
    setGravando(true);
    setErro('');
    const mensagem = await aoGravar(r);
    setGravando(false);
    if (mensagem) setErro(mensagem);
    else aoFechar();
  };

  const gravar = () => enviar({
    bobinaKgPorSemana: paraNumero(campos.bobinaKgPorSemana),
    maximoAntigos: paraNumero(campos.maximoAntigos) / 100,
    minimoComRecebivel: paraNumero(campos.minimoComRecebivel) / 100,
    margemDeMaterial: paraNumero(campos.margemDeMaterial) / 100,
    precoDiesel: paraNumero(campos.precoDiesel),
    kmPorLitro: paraNumero(campos.kmPorLitro),
    dataDeCorte: campos.dataDeCorte,
    capacidade: Object.fromEntries(SETORES.map((s) => [s.id, paraNumero(campos[`cap_${s.id}`])])) as Record<SetorId, number>,
    feriados,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-label="Regras da programação">
      <div className="w-full max-w-2xl rounded-xl bg-white p-5 text-[#141414] shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black">Regras da programação</h2>
            <p className="text-xs text-[#66635d]">
              Valem para as semanas calculadas pelo agente. Nas semanas gravadas os pedidos não mudam, só os avisos e os percentuais.
              {regras.alteradoEm && ` Última alteração: ${new Date(regras.alteradoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${regras.alteradoPor ? ` por ${regras.alteradoPor}` : ''}.`}
            </p>
          </div>
          <button type="button" onClick={aoFechar} className="rounded-lg p-1.5 hover:bg-neutral-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        <h3 className="mt-4 text-sm font-bold">Capacidade por dia (metros)</h3>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SETORES.map((s) => <React.Fragment key={s.id}>{campo(`cap_${s.id}`, s.nome, 'm')}</React.Fragment>)}
        </div>

        <h3 className="mt-5 text-sm font-bold">Semana</h3>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {campo('bobinaKgPorSemana', 'Bobina por semana (só aviso)', 'kg')}
          {campo('maximoAntigos', 'Máximo de pedidos antigos', '%')}
          {campo('minimoComRecebivel', 'Mínimo com recebível', '%')}
          <label className="block text-xs font-semibold text-[#66635d]">
            Novo é o emitido a partir de
            <input type="date" value={campos.dataDeCorte} onChange={(e) => setCampos((c) => ({ ...c, dataDeCorte: e.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm font-semibold text-[#141414]" />
          </label>
          {campo('margemDeMaterial', 'Material a mais por segurança', '%')}
        </div>

        <h3 className="mt-5 text-sm font-bold">Logística</h3>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {campo('precoDiesel', 'Preço do diesel', 'R$/l')}
          {campo('kmPorLitro', 'Consumo do caminhão', 'km/l')}
        </div>

        <h3 className="mt-5 text-sm font-bold">Dias sem produção</h3>
        <p className="text-xs text-[#66635d]">Além dos feriados nacionais, que já são considerados (municipal, ponte, férias coletivas).</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input type="date" value={novoFeriado} onChange={(e) => setNovoFeriado(e.target.value)} className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm" aria-label="Novo dia sem produção" />
          <button
            type="button"
            disabled={!novoFeriado}
            onClick={() => { setFeriados((f) => [...new Set([...f, novoFeriado])].sort()); setNovoFeriado(''); }}
            className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm font-semibold hover:bg-neutral-50 disabled:opacity-40"
          >
            Adicionar
          </button>
          {feriados.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 rounded-full bg-[#f1f1ee] px-2.5 py-1 text-xs font-semibold">
              {dataBr(f)}
              <button type="button" onClick={() => setFeriados((lista) => lista.filter((x) => x !== f))} aria-label={`Remover ${dataBr(f)}`}><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>

        {erro && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}

        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <button
            type="button"
            disabled={gravando}
            onClick={() => { if (window.confirm(`Voltar todas as regras ao padrão (corte ${padrao.capacidade.corte} m, colagem ${padrao.capacidade.colagem} m, ${padrao.bobinaKgPorSemana / 1000} t por semana...)?`)) void enviar(null); }}
            className="rounded-lg px-3 py-2 text-sm font-semibold text-[#66635d] hover:bg-neutral-100"
          >
            Voltar ao padrão
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={aoFechar} className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-semibold hover:bg-neutral-50">Cancelar</button>
            <button type="button" disabled={gravando} onClick={() => void gravar()} className="inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-[#141414] hover:bg-yellow-300 disabled:opacity-60">
              {gravando && <Loader2 className="h-4 w-4 animate-spin" />} Gravar regras
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Ban, Bot, Box, CalendarDays, ChartNoAxesCombined, ChevronDown, CircleCheck, Factory, FileDown, Gauge, ListChecks, ListOrdered, Loader2, Package, Plus, Printer, RefreshCw, Save, Search, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react';
import {
  ETAPAS_ADIANTADAS,
  SETORES,
  corteEmDiaSeparado,
  dataBr,
  diaCurto,
  moeda,
  nomeDoDia,
  num,
  rotuloCurto,
  semAcento,
  setoresDoDia,
  type CargaDoDia,
  type PedidoDoDia,
  type DestinoTransferencia,
  type DiaProgramado,
  type GrupoProgramacao,
  type ListaDeCorte,
  type MateriaisProgramacao,
  type PedidoDisponivel,
  type ProgramacaoDoMes,
  type RegrasProgramacao,
  type SemanaProgramada,
  type UsoDosSetores,
} from '../programacaoProducao';
import { ProgramacaoCalendario, type PosicaoCalendario } from './ProgramacaoCalendario';
import { ProgramacaoBusca, type AlvoDaBusca } from './ProgramacaoBusca';
import { listasDoPedido } from '../listasDeProducao';
import { ProgramacaoOrdensImpressas } from './ProgramacaoOrdensImpressas';
import { ProgramacaoListas } from './ProgramacaoListas';
import type { SubmoduloId, VisaoPcp } from '../modulos';
import { VISOES_PCP } from '../visoesPcp';
import { producaoConcluida, type AndamentoDoPedido, type SituacaoNaFabrica } from '../utils/andamentoPedidos';
import { ProgramacaoCargas, type VisaoDaCarteira } from './ProgramacaoCargas';
import { ProgramacaoStatus } from './ProgramacaoStatus';
import { ProgramacaoResumo } from './ProgramacaoResumo';
import { ProgramacaoIncluirPedido } from './ProgramacaoIncluirPedido';
import { ProgramacaoRegras } from './ProgramacaoRegras';
import { ProgramacaoVisaoGeral } from './ProgramacaoVisaoGeral';
import { ProgramacaoAssistente } from './ProgramacaoAssistente';
import { ProgramacaoAgente } from './ProgramacaoAgente';
import { ProgramacaoCancelados } from './ProgramacaoCancelados';

// Dashboard > Programação: a proposta de programação de produção do agente de PCP, calculada pelo serviço de pedidos
// (nomus-local) com a carteira do Nomus e as regras da GFERRO (encher a capacidade de cada dia, 30% antigos × 70% novos,
// 70% com recebível, capacidade por setor). O PCP pode editar à mão e gravar a semana (no nosso banco, nunca no Nomus);
// semana gravada não é mais recalculada.

const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const pct = (parte: number, total: number) => (total ? Math.round((parte / total) * 100) : 0);

function mesesDisponiveis(): { id: string; nome: string }[] {
  const hoje = new Date();
  return [0, 1, 2, 3].map((k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() + k, 1);
    return { id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, nome: `${NOMES_MES[d.getMonth()]}/${d.getFullYear()}` };
  });
}

// ---- Peças ----

/** Desenho do cabeçalho: uma telha trapezoidal em perspectiva, no amarelo da GFERRO. */
const PERFIL_DA_TELHA = Array.from({ length: 6 }, (_, i) => [[i * 72, 0], [i * 72 + 28, 0], [i * 72 + 40, -16], [i * 72 + 60, -16]]).flat();
const FundoDoCabecalho: React.FC = () => {
  const frente = PERFIL_DA_TELHA.map(([x, y]) => [x + 262, y + 126]);
  const fundo = PERFIL_DA_TELHA.map(([x, y]) => [x + 350, y + 46]);
  return (
    <svg className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[620px] md:block print:hidden" viewBox="0 0 620 140" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <path d="M150 140 L232 0 H258 L176 140 Z" fill="#facc15" opacity="0.55" />
      <path d="M190 140 L272 0 H280 L198 140 Z" fill="#facc15" opacity="0.25" />
      {frente.slice(1).map((ponto, i) => (
        // Cada face com um brilho: o topo mais claro, a descida mais escura.
        <polygon key={i} points={[frente[i], ponto, fundo[i + 1], fundo[i]].join(' ')} fill="#facc15" fillOpacity={[0.1, 0.24, 0.17, 0.05][i % 4]} stroke="#facc15" strokeOpacity="0.35" />
      ))}
    </svg>
  );
};

const Cartao: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)] text-[#141414] ${className.includes('p-0') ? '' : 'p-5'} ${className}`}>{children}</div>
);

const Indicador: React.FC<{ rotulo: string; valor: string; detalhe?: string; alerta?: boolean }> = ({ rotulo, valor, detalhe, alerta }) => (
  <div className="bg-white px-4 py-3 text-[#141414]">
    <small className="flex items-center gap-1.5 text-xs font-medium text-[#66635d]">
      {alerta && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e8243c]" aria-hidden="true" />}
      {rotulo}
    </small>
    <strong className={`mt-1.5 block text-xl font-bold tabular-nums leading-tight tracking-tight ${alerta ? 'text-[#d4162f]' : ''}`}>{valor}</strong>
    {detalhe && <span className="mt-1 block text-xs text-[#9a978f]">{detalhe}</span>}
  </div>
);

/** Os indicadores num painel só, separados por um fio. */
const Painel: React.FC<{ colunas: string; children: React.ReactNode }> = ({ colunas, children }) => (
  <section className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-[#efeeeb] ring-1 ring-black/[0.07] [&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1 ${colunas}`}>{children}</section>
);

function corDaBarra(ocupacao: number) {
  if (ocupacao > 100) return 'bg-[#e8243c]';
  if (ocupacao >= 95) return 'bg-yellow-400';
  return 'bg-[#141414]';
}

const BarrasSetores: React.FC<{ setores: UsoDosSetores; compacto?: boolean; rotulos?: Partial<Record<string, string>> }> = ({ setores, compacto, rotulos }) => (
  <div className={`grid gap-3 ${compacto ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6' : 'grid-cols-1 sm:grid-cols-3 xl:grid-cols-6'}`}>
    {SETORES.map(({ id, nome }) => {
      const u = setores[id];
      return (
        <div key={id} title={`${nome}: ${num(u.m2)} de ${num(u.capacidade)} m`}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-bold">{nome}{rotulos?.[id] && <span className="font-medium text-[#66635d]"> · {rotulos[id]}</span>}</span>
            <span className={`font-bold tabular-nums ${u.ocupacao >= 95 ? 'text-[#b45309]' : 'text-[#66635d]'}`}>{num(u.ocupacao, 0)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#ecebe7]">
            <i className={`block h-full rounded-full ${corDaBarra(u.ocupacao)}`} style={{ width: `${Math.min(100, u.ocupacao)}%` }} />
          </div>
          <span className="mt-0.5 block text-[11px] tabular-nums text-[#66635d]">{num(u.m2)} / {num(u.capacidade)} m</span>
        </div>
      );
    })}
  </div>
);

const ListaQtd: React.FC<{ titulo: string; total: string; itens: { nome: string; quantidade: number }[]; unidade: string; casas?: number }> = ({ titulo, total, itens, unidade, casas = 0 }) => (
  <div className="rounded-xl bg-[#f7f7f5] p-3">
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs font-bold text-[#66635d]">{titulo}</span>
      <strong className="text-base font-black tabular-nums">{total}</strong>
    </div>
    {itens.length > 0 && (
      <ul className="mt-1.5 max-h-52 space-y-0.5 overflow-y-auto pr-1 text-xs print:max-h-none">
        {itens.map((x) => (
          <li key={x.nome} className="flex justify-between gap-2"><span className="truncate">{x.nome}</span><span className="shrink-0 tabular-nums">{num(x.quantidade, casas)} {unidade}</span></li>
        ))}
      </ul>
    )}
  </div>
);

/** Colunas dos quadros de material em tela larga, conforme quantos aparecem. */
const COLUNAS_DE_MATERIAL: Record<number, string> = { 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5', 6: 'xl:grid-cols-3' };

const Materiais: React.FC<{ m: MateriaisProgramacao }> = ({ m }) => (
  <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${COLUNAS_DE_MATERIAL[4 + Number(!!m.bobinaForroKg) + Number(!!m.forroPvcM)]}`}>
    <ListaQtd titulo="Bobina" total={`${num(m.bobinaKg)} kg`} itens={m.bobinaPorPerfil} unidade="kg" />
    {!!m.bobinaForroKg && <ListaQtd titulo="Bobina do forro" total={`${num(m.bobinaForroKg)} kg`} itens={m.bobinaForroPorCor ?? []} unidade="kg" />}
    <ListaQtd titulo="Chapa forro" total={`${num(m.chapaForroM)} m`} itens={m.chapaForroPorCor} unidade="m" />
    {!!m.forroPvcM && <ListaQtd titulo="Forro PVC" total={`${num(m.forroPvcM)} m`} itens={m.forroPvcPorCor ?? []} unidade="m" />}
    <ListaQtd titulo="Isolante e cola" total={`${num(m.colaTubos)} tubos`} itens={[{ nome: 'EPS (m)', quantidade: m.epsM }, { nome: 'PIR (m)', quantidade: m.pirM }].filter((x) => x.quantidade > 0)} unidade="" />
    <ListaQtd titulo="Tinta" total={`${num(m.tintaKg, 1)} kg`} itens={m.tintaPorCor} unidade="kg" casas={1} />
  </div>
);

const Grupos: React.FC<{ semana: SemanaProgramada }> = ({ semana }) => {
  const [aba, setAba] = useState<'porPerfil' | 'porCor' | 'porRegiao'>('porRegiao');
  const grupos: GrupoProgramacao[] = semana.grupos[aba];
  return (
    <Cartao>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Pedidos da semana agrupados</h2>
        <div className="flex rounded-lg bg-[#f1f1ee] p-0.5 text-xs font-bold">
          {([['porRegiao', 'Rota / região'], ['porPerfil', 'Perfil'], ['porCor', 'Cor']] as const).map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => setAba(id)} className={`rounded-xl px-3 py-1.5 ${aba === id ? 'bg-white text-[#141414]' : 'text-[#66635d]'}`}>{rotulo}</button>
          ))}
        </div>
      </div>
      <div className="mt-3 divide-y divide-[#efeeeb]">
        {grupos.map((g) => (
          <div key={g.nome} className="grid grid-cols-1 gap-1 py-2 text-sm md:grid-cols-[220px_1fr]">
            <div>
              <b>{g.nome}</b>
              <span className="block text-xs text-[#66635d]">{g.pedidos.length} pedidos · {num(g.bobinaKg)} kg · {num(g.metros)} m²</span>
            </div>
            <div className="text-xs leading-relaxed text-[#33322f]">
              {[...g.pedidos].sort((a, b) => a.codigo.localeCompare(b.codigo)).map((p) => (
                <span key={p.codigo} className="mr-1.5 inline-block" title={`${p.cliente} · ${num(p.bobinaKg)} kg`}>
                  {p.codigo.replace('PD ', '')}{aba === 'porRegiao' && p.rota ? <span className="text-[#9a978f]"> r{p.rota}</span> : null}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Cartao>
  );
};

const avaliarTransportadora = (c: CargaDoDia) => c.km > 600 && c.kg < 2000;

interface Edicao {
  semanaInicio: string;
  datas: string[];
  destinos: DestinoTransferencia[];
  ocupado: boolean;
  subir: (indice: number, passo: number) => void;
  transferir: (numero: number, codigo: string, paraInicio: string, paraDia: string) => void;
  dividir: (numero: number, para: string) => void;
  excluir: (numero: number, codigo: string) => void;
  painelAdicionar: React.ReactNode;
}


const BotaoIcone: React.FC<{ rotulo: string; desativado?: boolean; onClick: () => void; children: React.ReactNode }> = ({ rotulo, desativado, onClick, children }) => (
  <button type="button" title={rotulo} aria-label={rotulo} disabled={desativado} onClick={onClick} className="rounded-lg border border-neutral-200 bg-white p-1 hover:border-[#141414] disabled:opacity-30">{children}</button>
);

const SEM_FILTRO = { busca: '', rota: '', perfil: '', cor: '', tipo: '' };

const TIPOS: Record<string, (p: PedidoDoDia) => boolean> = {
  Novos: (p) => p.novo,
  Antigos: (p) => !p.novo,
  'Com valor a receber': (p) => p.temRecebivel,
  Quitados: (p) => !p.temRecebivel,
};

/** Valores que aparecem no dia; pedido com mais de um perfil ou cor vem como "A / B". */
const opcoes = (pedidos: PedidoDoDia[], campo: (p: PedidoDoDia) => string) =>
  [...new Set(pedidos.flatMap((p) => campo(p).split(' / ')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

const rotaDe = (p: PedidoDoDia) => (p.rotaNumero == null ? 'Sem rota' : `Rota ${p.rotaNumero}`);

/** O que os setores com folga fazem neste dia por conta dos dias seguintes. */
const Adiantados: React.FC<{ dia: DiaProgramado }> = ({ dia }) => {
  const etapas = ETAPAS_ADIANTADAS.filter((e) => e.id === 'pintura' || dia.corteNesteDia === undefined)
    .map((e) => ({ ...e, lista: dia.adiantados?.[e.id] ?? [], quando: e.id === 'pintura' ? dia.dia : dia.corte }))
    .filter((e) => e.lista.length);
  if (!etapas.length) return null;
  return (
    <Cartao>
      <h4 className="text-sm font-bold">Adiantar neste dia <span className="font-medium text-[#66635d]">(pedidos dos próximos dias desta semana, para o setor não ficar parado)</span></h4>
      <div className="mt-3 grid gap-4 lg:grid-cols-3">
        {etapas.map((e) => {
          const bobina = e.lista.reduce((t, a) => t + a.bobinaKg, 0);
          return (
            <div key={e.id}>
              <p className="text-xs font-bold">{e.nome} · {rotuloCurto(e.quando)}</p>
              <p className="text-[11px] text-[#66635d]">{e.lista.length} pedidos · {num(e.lista.reduce((t, a) => t + a.m, 0))} m{bobina > 0 && ` · ${num(bobina)} kg de bobina`}</p>
              <ul className="mt-1.5 max-h-56 divide-y divide-[#efeeeb] overflow-y-auto text-xs print:max-h-none">
                {e.lista.map((a) => (
                  <li key={`${a.numero}-${a.parte?.numero ?? 0}`} className="flex items-center gap-2 py-1" title={a.cliente}>
                    <b className="whitespace-nowrap">{a.codigo}{a.parte && ` (${a.parte.numero}/${a.parte.de})`}</b>
                    <span className="min-w-0 flex-1 truncate text-[#66635d]">{a.cliente}</span>
                    <span className="whitespace-nowrap tabular-nums">{num(a.m)} m</span>
                    <span className="whitespace-nowrap text-[#9a978f]">de {diaCurto(a.producao)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Cartao>
  );
};

const QUADROS_DE_CORTE = [['corte', 'Corte da telha'], ['corteForro', 'Corte da chapa forro']] as const;

/** As tabelas do que cortar: telha e chapa forro. `para` é a produção que o corte atende; o resto é adiantado. */
const TabelasDeCorte: React.FC<{ lista: ListaDeCorte }> = ({ lista }) => (
  <>
    {QUADROS_DE_CORTE.map(([setor, nome]) => {
      const kg = lista[setor].reduce((t, l) => t + l.bobinaKg, 0);
      const comBobina = setor === 'corte' || kg > 0; // a chapa forro sai de bobina própria
      const bobina = setor === 'corte' ? 'bobina' : 'bobina do forro';
      return lista[setor].length > 0 && (
      <Cartao key={setor} className="overflow-hidden p-0 pb-2">
        <h4 className="px-5 pt-4 text-sm font-bold">
          {nome} <span className="font-medium text-[#66635d]">({lista[setor].length} pedidos · {num(lista[setor].reduce((t, l) => t + l.m, 0))} m{comBobina && ` · ${num(kg)} kg de ${bobina}`})</span>
        </h4>
        <div className="mt-2 max-h-96 overflow-auto print:max-h-none">
          <table className="w-full min-w-[720px] text-left text-xs [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
            <thead className="border-b border-[#e6e5e1] text-[11px] text-[#9a978f]">
              <tr>
                <th className="px-3 py-2">#</th><th className="px-2 py-2">Pedido</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Perfil</th><th className="px-2 py-2">Cor</th>
                <th className="px-2 py-2 text-right">Metros</th>{comBobina && <th className="px-2 py-2 text-right">{bobina} (kg)</th>}<th className="px-3 py-2">Produção</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeeeb]">
              {lista[setor].map((l, i) => (
                <tr key={`${l.numero}-${l.parte?.numero ?? 0}`}>
                  <td className="px-3 py-1.5 tabular-nums text-[#9a978f]">{i + 1}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-bold">{l.codigo}{l.parte && ` (${l.parte.numero}/${l.parte.de})`}</td>
                  <td className="max-w-[220px] truncate px-2 py-1.5" title={l.cliente}>{l.cliente}</td>
                  <td className="px-2 py-1.5">{l.perfil}</td>
                  <td className="px-2 py-1.5">{l.cor}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{num(l.m)}</td>
                  {comBobina && <td className="px-2 py-1.5 text-right tabular-nums">{l.bobinaKg > 0 ? num(l.bobinaKg) : '—'}</td>}
                  <td className="whitespace-nowrap px-3 py-1.5">
                    {rotuloCurto(l.producao)}
                    {l.adiantado && <span className="ml-1 rounded bg-[#fff4d6] px-1 py-px text-[9px] font-bold text-[#8a5a00]">ADIANTADO</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>
      );
    })}
  </>
);

/** O corte de um sábado (dia sem produção): o que cortar para a produção seguinte e o que adiantar. */
const CorteSeparado: React.FC<{ dia: DiaProgramado }> = ({ dia }) => (
  <div className="space-y-3">
    <Cartao>
      <h3 className="text-lg font-black">Corte de {nomeDoDia(dia.corte).toLowerCase()}, {dataBr(dia.corte)}</h3>
      <p className="mt-1 text-sm text-[#66635d]">Só corte, para a produção de {rotuloCurto(dia.dia)}.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {QUADROS_DE_CORTE.map(([setor, nome]) => {
          const u = dia.setores[setor];
          return (
            <div key={setor}>
              <div className="flex justify-between text-xs font-bold"><span>{nome}</span><span>{num(u.ocupacao)}%</span></div>
              <div className="mt-1 h-2 rounded-full bg-[#f1f1ee]"><div className={`h-2 rounded-full ${corDaBarra(u.ocupacao)}`} style={{ width: `${Math.min(100, u.ocupacao)}%` }} /></div>
              <span className="text-[11px] text-[#66635d]">{num(u.m2)} / {num(u.capacidade)} m</span>
            </div>
          );
        })}
      </div>
    </Cartao>
    {dia.listaDeCorte && <TabelasDeCorte lista={dia.listaDeCorte} />}
  </div>
);

/** Cores das linhas pelo andamento na fábrica. */
const SITUACOES: Record<SituacaoNaFabrica, { nome: string; fundo: string; barra: string; ponto: string }> = {
  pronto: { nome: 'Chegou na expedição', fundo: 'bg-[#d5f0de]', barra: 'shadow-[inset_4px_0_0_#15803d]', ponto: 'bg-[#15803d]' },
  produzindo: { nome: 'Em produção', fundo: 'bg-[#fdeea6]', barra: 'shadow-[inset_4px_0_0_#eab308]', ponto: 'bg-[#eab308]' },
  parado: { nome: 'Não começou', fundo: 'bg-[#fbdada]', barra: 'shadow-[inset_4px_0_0_#d4162f]', ponto: 'bg-[#d4162f]' },
};

/** `pedidos` null = ainda sem resposta do Apontamento; as linhas ficam sem cor. */
interface Fabrica { pedidos: Record<number, AndamentoDoPedido> | null; falhou: boolean; atualizadoEm?: string }

/** Pedido que não está no quadro do Apontamento ainda não começou nada. */
const andamentoDe = (fabrica: Fabrica | undefined, numero: number): (AndamentoDoPedido & { semOrdem?: boolean }) | null =>
  !fabrica?.pedidos ? null : fabrica.pedidos[numero] ?? { situacao: 'parado', setores: [], semOrdem: true };

const dicaDoAndamento = (a: AndamentoDoPedido & { semOrdem?: boolean }) =>
  a.semOrdem ? 'Não começou: sem ordem de produção no Apontamento' : a.setores.length ? `Em produção: ${a.setores.join(', ')}` : SITUACOES[a.situacao].nome;

const Dia: React.FC<{ dia: DiaProgramado; margem: number; edicao?: Edicao; visao?: VisaoDaCarteira; destaque?: Destaque; fabrica?: Fabrica }> = ({ dia, margem, edicao, visao, destaque, fabrica }) => {
  const [adicionando, setAdicionando] = useState(false);
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const linhaDestacada = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (!destaque) return;
    setFiltro(SEM_FILTRO);
    // espera a lista sem filtro aparecer
    const espera = setTimeout(() => linhaDestacada.current?.scrollIntoView({ block: 'center' }), 50);
    return () => clearTimeout(espera);
  }, [destaque?.vez]);
  const filtrando = Object.values(filtro).some(Boolean);
  const termo = semAcento(filtro.busca.trim());
  // O número de ordem e as setas usam a posição na lista inteira do dia, não na filtrada.
  const linhas = dia.pedidos.map((p, i) => ({ p, i })).filter(({ p }) =>
    (!termo || semAcento(`${p.codigo} ${p.cliente} ${p.cidade}`).includes(termo))
    && (!filtro.rota || rotaDe(p) === filtro.rota)
    && (!filtro.perfil || p.perfil.split(' / ').includes(filtro.perfil))
    && (!filtro.cor || p.cor.split(' / ').includes(filtro.cor))
    && (!filtro.tipo || TIPOS[filtro.tipo](p)));
  const selecao = (campo: 'rota' | 'perfil' | 'cor' | 'tipo', rotulo: string, valores: string[]) => (
    <select value={filtro[campo]} onChange={(e) => setFiltro((f) => ({ ...f, [campo]: e.target.value }))} aria-label={`Filtrar por ${campo}`} className={`rounded-lg border bg-white px-2 py-1.5 font-semibold ${filtro[campo] ? 'border-[#141414] text-[#141414]' : 'border-neutral-200'}`}>
      <option value="">{rotulo}</option>
      {valores.map((v) => <option key={v} value={v}>{v}</option>)}
    </select>
  );
  return (
    <div className="space-y-3">
      <Cartao>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-black">Produção de {nomeDoDia(dia.dia).toLowerCase()}, {dataBr(dia.dia)}</h3>
          <span className="text-sm text-[#66635d]">{dia.pedidos.length} pedidos · {num(dia.bobinaKg)} kg de bobina · {num(dia.m2)} m²</span>
        </div>
        <p className="mt-1 text-sm">A receber na entrega: <b className="text-lg font-black text-[#0f7a45]">{moeda(dia.aReceber)}</b> <span className="text-xs text-[#66635d]">(carga de {rotuloCurto(dia.carrega)})</span></p>
        <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <li className="rounded-full bg-[#f1f1ee] px-2.5 py-1">1. Corte: {nomeDoDia(dia.corte).toLowerCase()}, {diaCurto(dia.corte)}</li>
          <li className="text-[#9a978f]" aria-hidden="true">›</li>
          <li className="rounded-full bg-[#f1f1ee] px-2.5 py-1">2. Pintura, colagem e expedição: {nomeDoDia(dia.dia).toLowerCase()}, {diaCurto(dia.dia)}</li>
          <li className="text-[#9a978f]" aria-hidden="true">›</li>
          <li className="rounded-full bg-[#f1f1ee] px-2.5 py-1">3. Carrega: {nomeDoDia(dia.carrega).toLowerCase()}, {diaCurto(dia.carrega)}</li>
        </ol>
        <p className="mt-1.5 text-xs text-[#66635d]">Regiões: {dia.regioes.join(', ') || '—'}</p>
        <div className="mt-4"><BarrasSetores setores={setoresDoDia(dia)} compacto rotulos={dia.corteNesteDia === undefined ? undefined : { corte: dia.corteNesteDia ? `para ${rotuloCurto(dia.corteNesteDia.para)}` : 'sem corte', corteForro: dia.corteNesteDia ? `para ${rotuloCurto(dia.corteNesteDia.para)}` : 'sem corte' }} /></div>
        <h4 className="mt-5 text-sm font-bold">Material do dia <span className="font-medium text-[#66635d]">(com {num(margem * 100)}% de segurança; a bobina precisa estar no corte, {nomeDoDia(dia.corte).toLowerCase()} {diaCurto(dia.corte)})</span></h4>
        <div className="mt-2"><Materiais m={dia.materiaisComMargem} /></div>
      </Cartao>

      {dia.corteNesteDia && (
        <>
          <h4 className="px-1 pt-1 text-base font-black">Cortar nesta data ({rotuloCurto(dia.dia)}) <span className="text-sm font-semibold text-[#66635d]">para a produção de {rotuloCurto(dia.corteNesteDia.para)}</span></h4>
          <TabelasDeCorte lista={dia.corteNesteDia.linhas} />
        </>
      )}

      <Adiantados dia={dia} />

      <Cartao className="overflow-hidden p-0 pb-2">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
          <Factory className="h-4 w-4 text-[#141414]" aria-hidden="true" />
          <h4 className="text-sm font-bold">O que será produzido <span className="font-medium text-[#66635d]">(na ordem de produção)</span></h4>
          {edicao && (
            <button type="button" onClick={() => setAdicionando((v) => !v)} aria-expanded={adicionando} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-2 py-1.5 text-xs font-bold text-[#141414] hover:bg-yellow-300 print:hidden">
              {adicionando ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />} {adicionando ? 'Fechar' : 'Adicionar pedido'}
            </button>
          )}
        </div>
        {adicionando && edicao?.painelAdicionar}
        {fabrica?.pedidos && (
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-3 text-xs print:hidden" aria-label="Andamento na fábrica">
            {(Object.keys(SITUACOES) as SituacaoNaFabrica[]).map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${SITUACOES[s].ponto}`} aria-hidden="true" />
                {SITUACOES[s].nome} <b className="tabular-nums">{dia.pedidos.filter((x) => andamentoDe(fabrica, x.numero)?.situacao === s).length}</b>
              </li>
            ))}
          </ul>
        )}
        {fabrica?.falhou && !fabrica.pedidos && <p className="px-5 pt-3 text-xs text-[#d4162f] print:hidden">Sem contato com o Apontamento: pedidos sem cor.</p>}
        {visao && (
          <div className="flex flex-wrap items-center gap-2 px-5 pt-3 text-xs print:hidden">
            <label className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2 py-1.5">
              <Search className="h-3.5 w-3.5 text-[#9a978f]" aria-hidden="true" />
              <input value={filtro.busca} onChange={(e) => setFiltro((f) => ({ ...f, busca: e.target.value }))} placeholder="Pedido, cliente ou cidade" aria-label="Filtrar pedidos do dia" className="w-48 outline-none" />
            </label>
            {selecao('rota', 'Todas as rotas', opcoes(dia.pedidos, rotaDe))}
            {selecao('perfil', 'Todos os perfis', opcoes(dia.pedidos, (x) => x.perfil))}
            {selecao('cor', 'Todas as cores', opcoes(dia.pedidos, (x) => x.cor))}
            {selecao('tipo', 'Todos os pedidos', Object.keys(TIPOS))}
            {filtrando && (
              <>
                <span className="text-[#66635d]">
                  <b className="text-[#141414]">{linhas.length} de {dia.pedidos.length}</b> · {num(linhas.reduce((t, x) => t + x.p.m2, 0))} m² · {num(linhas.reduce((t, x) => t + x.p.bobinaKg, 0))} kg · {moeda(linhas.reduce((t, x) => t + x.p.aReceberNoDia, 0))} a receber
                </span>
                <button type="button" onClick={() => setFiltro(SEM_FILTRO)} className="font-bold text-[#141414]">Limpar filtros</button>
              </>
            )}
          </div>
        )}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
            <thead className="border-b border-[#e6e5e1] text-[11px] text-[#9a978f]">
              <tr>
                <th className="px-2 py-2">#</th><th className="px-2 py-2">Pedido</th><th className="px-2 py-2">Lista</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Destino</th>
                <th className="px-2 py-2 text-right">Rota</th><th className="px-2 py-2">Perfil</th><th className="px-2 py-2">Cor</th><th className="px-2 py-2">Prazo</th>
                <th className="px-2 py-2 text-right">Telha (m²)</th><th className="px-2 py-2 text-right">Bobina (kg)</th><th className="px-2 py-2 text-right">A receber</th>
                {edicao && <th className="sticky right-0 bg-white px-2 py-2 print:hidden">Editar</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeeeb]">
              {filtrando && linhas.length === 0 && <tr><td colSpan={13} className="px-3 py-3 text-[#66635d]">Nenhum pedido do dia com esse filtro.</td></tr>}
              {linhas.map(({ p, i }) => {
                const andamento = andamentoDe(fabrica, p.numero);
                const marcado = destaque?.numero === p.numero;
                const fundo = andamento ? SITUACOES[andamento.situacao].fundo : marcado ? 'bg-yellow-200' : p.novo ? 'bg-[#fdf6d3]' : '';
                return (
                <tr key={p.codigo} ref={marcado ? linhaDestacada : undefined} title={andamento ? dicaDoAndamento(andamento) : undefined} className={`${fundo} ${marcado ? 'outline outline-2 -outline-offset-2 outline-[#141414]' : ''}`}>
                  <td className={`px-2 py-1 tabular-nums text-[#66635d] ${andamento ? SITUACOES[andamento.situacao].barra : ''}`}>
                    <div className="flex items-center gap-1">
                      <span className="w-4">{i + 1}</span>
                      {edicao && !filtrando && (
                        <span className="flex flex-col print:hidden">
                          <button type="button" title="Subir na ordem" aria-label={`Subir ${p.codigo}`} disabled={edicao.ocupado || i === 0} onClick={() => edicao.subir(i, -1)} className="rounded-lg hover:bg-[#fbeeb0] hover:text-[#141414] disabled:invisible"><ArrowUp className="h-3 w-3" /></button>
                          <button type="button" title="Descer na ordem" aria-label={`Descer ${p.codigo}`} disabled={edicao.ocupado || i === dia.pedidos.length - 1} onClick={() => edicao.subir(i, 1)} className="rounded-lg hover:bg-[#fbeeb0] hover:text-[#141414] disabled:invisible"><ArrowDown className="h-3 w-3" /></button>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-bold">
                    {p.codigo}
                    {p.parte && <span className="ml-1 rounded bg-[#f59a14] px-1 py-px text-[9px] font-bold text-white" title={`Pedido maior que a capacidade de um dia, dividido em ${p.parte.de} dias; cada parte carrega no dia útil seguinte`}>PARTE {p.parte.numero}/{p.parte.de}</span>}
                    {p.novo && <span className="ml-1 rounded bg-yellow-400 px-1 py-px text-[9px] font-bold text-[#141414]">NOVO</span>}
                    {([['CORTE', p.cortadoEm], ['FORRO', p.forroCortadoEm], ['PINTURA', p.pintadoEm]] as const).map(([rotulo, em]) => em && (
                      <span key={rotulo} className="ml-1 rounded bg-[#fff4d6] px-1 py-px text-[9px] font-bold text-[#8a5a00]" title={`Etapa adiantada para ${rotuloCurto(em)}`}>{rotulo} {diaCurto(em)}</span>
                    ))}
                    {p.foraDaCarteira && <span className="ml-1 rounded bg-[#d4162f] px-1 py-px text-[9px] font-bold text-white" title="Entregue, cancelado ou baixado depois que a semana foi gravada">SAIU DA CARTEIRA</span>}
                    {!p.temRecebivel && <span className="ml-1 rounded bg-neutral-200 px-1 py-px text-[9px] font-bold text-neutral-600" title="Sem valor a receber na entrega">QUITADO</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-bold tabular-nums">{listasDoPedido(p.numero).join(' e ') || <span className="font-normal text-[#9a978f]">—</span>}</td>
                  <td className="max-w-[170px] truncate px-2 py-1.5" title={p.cliente}>{p.cliente}</td>
                  <td className="px-2 py-1.5">{p.cidade || <span className="text-[#d4162f]">cidade não informada</span>}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{p.rotaNumero ?? '—'}</td>
                  <td className="px-2 py-1.5">{p.perfil}</td>
                  <td className="px-2 py-1.5">{p.cor}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">{dataBr(p.prazo)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{num(p.m2)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{num(p.bobinaKg)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
                    {p.parte && p.aReceberNoDia === 0 && p.aReceber > 0
                      ? <span className="text-[#9a978f]" title={`${moeda(p.aReceber)} entram na última parte`}>na última parte</span>
                      : p.aReceberNoDia > 0 ? moeda(p.aReceberNoDia) : <span className="text-[#9a978f]">—</span>}
                  </td>
                  {edicao && (
                    <td className={`sticky right-0 whitespace-nowrap px-2 py-1 shadow-[-6px_0_6px_-6px_rgba(11,31,74,0.18)] print:hidden ${fundo || 'bg-white'}`}>
                      <div className="flex items-center gap-1">
                        <select
                          value=""
                          disabled={edicao.ocupado}
                          onChange={(e) => {
                            const [alvo, data] = e.target.value.split('|');
                            if (alvo === 'dividir') edicao.dividir(p.numero, data);
                            else if (alvo) edicao.transferir(p.numero, p.codigo, alvo, data);
                          }}
                          className="w-[84px] rounded-lg border border-neutral-200 bg-white px-1 py-1 text-[11px] font-semibold"
                          aria-label={`Transferir ${p.codigo}`}
                        >
                          <option value="">Mover…</option>
                          {edicao.destinos.map((s) => (
                            <optgroup key={s.inicio} label={`${s.nome} (${s.periodo})${s.inicio === edicao.semanaInicio ? ' · esta semana' : ''}`}>
                              {s.dias.filter((d) => d !== dia.dia).map((d) => <option key={d} value={`${s.inicio}|${d}`}>{rotuloCurto(d)}</option>)}
                            </optgroup>
                          ))}
                          <optgroup label="Dividir em partes iguais">
                            {edicao.datas.filter((d) => d !== dia.dia).map((d) => <option key={d} value={`dividir|${d}`}>também em {rotuloCurto(d)}</option>)}
                          </optgroup>
                        </select>
                        <BotaoIcone rotulo={`Excluir ${p.codigo} deste dia`} desativado={edicao.ocupado} onClick={() => edicao.excluir(p.numero, p.codigo)}><Trash2 className="h-3 w-3 text-[#d4162f]" /></BotaoIcone>
                      </div>
                    </td>
                  )}
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Cartao>

      <ProgramacaoCargas dia={dia} visao={visao} />
    </div>
  );
};

/** Pedido achado pela busca; `vez` muda a cada escolha, para a tela rolar até ele de novo. */
type Destaque = AlvoDaBusca & { vez: number };

// ---- Tela ----

/** As abas, na ordem da tela; cada uma é uma visão que o administrador libera por usuário. */
const ABAS = [['material', 'Material', Box], ['programacao', 'Programação', ListChecks], ['status', 'Programação Status', CircleCheck], ['resumo', 'Resumo', Gauge], ['calendario', 'Calendário', CalendarDays], ['cancelados', 'Cancelados', Ban], ['agente', 'Agente IA', Bot], ['impressas', 'Ordens impressas', Printer], ['listas', 'Listas Programação PCP', ListOrdered]] as const;

export const ProgramacaoProducao: React.FC<{ submodulos?: SubmoduloId[] }> = ({ submodulos = VISOES_PCP }) => {
  const permitida = (id: VisaoPcp) => submodulos.includes(`pcp:${id}`);
  const abasPermitidas = ABAS.filter(([id]) => permitida(id));
  const meses = useMemo(mesesDisponiveis, []);
  const [mes, setMes] = useState(meses[0].id);
  const [dados, setDados] = useState<ProgramacaoDoMes | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [semanaSel, setSemanaSel] = useState(0);
  const [diaSel, setDiaSel] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<{ erro: boolean; texto: string } | null>(null);
  const [verRegras, setVerRegras] = useState(false);
  /** A tela abre na visão geral do material; a programação (semanas e dias) fica na outra aba. */
  const [aba, setAba] = useState<VisaoPcp>(abasPermitidas[0]?.[0] ?? 'material');
  /** Abre a aba só se o usuário tem essa visão (os atalhos entre telas passam por aqui). */
  const abrir = (id: VisaoPcp) => { if (permitida(id)) setAba(id); };
  useEffect(() => { if (!permitida(aba) && abasPermitidas[0]) setAba(abasPermitidas[0][0]); });
  /** O que está aberto no calendário (semana, quinzena ou mês); continua igual ao trocar de aba ou de mês. */
  const [calendario, setCalendario] = useState<PosicaoCalendario>({ visao: 'semana', foco: '' });
  /** Escolha da busca esperando o mês dela carregar, e o pedido que fica marcado no dia. */
  const [alvo, setAlvo] = useState<AlvoDaBusca | null>(null);
  const [destaque, setDestaque] = useState<Destaque | null>(null);
  /** Período escolhido para o relatório; null = acompanha o dia aberto na tela. */
  const [periodoEscolhido, setPeriodoEscolhido] = useState<{ de: string; ate: string } | null>(null);
  const [gerando, setGerando] = useState(false);
  /** "Atualizar": a busca no Nomus roda em segundo plano no serviço; a tela acompanha até acabar. */
  const [atualizando, setAtualizando] = useState(false);
  const telaAberta = useRef(true);
  useEffect(() => () => { telaAberta.current = false; }, []);

  /** `manter`: recarrega sem voltar para a primeira semana/dia (depois de uma edição). */
  const carregar = useCallback(async (m: string, manter = false) => {
    setCarregando(true);
    setErro('');
    try {
      const resposta = await fetch(`/api/dashboard/programacao?mes=${m}`, { credentials: 'include' });
      const corpo = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(corpo?.error || 'Não foi possível calcular a programação.');
      setDados(corpo);
      if (!manter) {
        setSemanaSel(0);
        setDiaSel(0);
        setRecado(null);
      }
      return corpo as ProgramacaoDoMes;
    } catch (e: any) {
      setDados(null);
      setErro(e?.message || 'Não foi possível calcular a programação.');
      return null;
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(mes); }, [mes, carregar]);

  /** Andamento na fábrica: relê a cada minuto enquanto uma das telas que o usam está aberta. */
  const [fabrica, setFabrica] = useState<Fabrica>({ pedidos: null, falhou: false });
  /** Sobe a cada clique em "Atualizar" para reler também o andamento da fábrica na hora. */
  const [rodada, setRodada] = useState(0);
  useEffect(() => {
    if (aba !== 'programacao' && aba !== 'status' && aba !== 'resumo' && aba !== 'listas') return;
    let cancelado = false;
    const buscar = () => fetch('/api/dashboard/programacao/andamento-pedidos', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((corpo) => { if (!cancelado) setFabrica({ pedidos: corpo.pedidos, falhou: false, atualizadoEm: corpo.atualizadoEm }); })
      .catch(() => { if (!cancelado) setFabrica((f) => ({ ...f, falhou: true })); });
    void buscar();
    const repete = setInterval(buscar, 60_000);
    return () => { cancelado = true; clearInterval(repete); };
  }, [aba, dados?.geradoEm, rodada]);

  useEffect(() => {
    if (!alvo || dados?.mes !== alvo.mes) return;
    const s = dados.semanas.findIndex((x) => x.inicio === alvo.inicio);
    if (s >= 0) {
      setSemanaSel(s);
      setDiaSel(Math.max(0, dados.semanas[s].dias.findIndex((d) => d.dia === alvo.dia)));
      setPeriodoEscolhido(null);
      setDestaque((a) => ({ ...alvo, vez: (a?.vez ?? 0) + 1 }));
    }
    setAlvo(null);
  }, [alvo, dados]);

  const irAoPedido = (escolhido: AlvoDaBusca) => {
    setAlvo(escolhido);
    setRecado(null);
    setMes(escolhido.mes);
  };

  const semana = dados?.semanas[semanaSel] ?? null;
  const dia = semana?.dias[diaSel] ?? null;
  // Índice negativo = o corte separado (sábado) que atende o dia de produção -diaSel - 1.
  const diaDoCorteSeparado = diaSel < 0 ? semana?.dias[-diaSel - 1] ?? null : null;
  const p = dados?.parametros;
  const totalMes = useMemo(() => {
    const s = dados?.semanas ?? [];
    const cargas = s.flatMap((x) => x.dias.flatMap((d) => d.cargas));
    return {
      pedidos: s.reduce((t, x) => t + x.pedidos.length, 0),
      bobinaKg: s.reduce((t, x) => t + x.bobinaKg, 0),
      m2: s.reduce((t, x) => t + x.metrosDeTelha, 0),
      aReceber: s.reduce((t, x) => t + x.aReceber, 0),
      viagens: cargas.length,
      km: cargas.reduce((t, c) => t + c.km, 0),
      diesel: cargas.reduce((t, c) => t + c.diesel, 0),
    };
  }, [dados]);
  const logisticaSemana = useMemo(() => {
    const cargas = semana?.dias.flatMap((d) => d.cargas) ?? [];
    return { viagens: cargas.length, km: cargas.reduce((t, c) => t + c.km, 0), diesel: cargas.reduce((t, c) => t + c.diesel, 0), avaliar: cargas.filter(avaliarTransportadora).length };
  }, [semana]);

  /** Manda a edição para o servidor e recalcula a tela. `erro` vem vazio quando deu certo. */
  const enviar = async (caminho: string, method: 'POST' | 'PUT' | 'DELETE', corpo?: unknown): Promise<{ erro: string; novos: ProgramacaoDoMes | null }> => {
    setOcupado(true);
    setRecado(null);
    try {
      const resposta = await fetch(`/api/dashboard/programacao/${caminho}`, {
        method,
        credentials: 'include',
        headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      const json = await resposta.json().catch(() => null);
      if (!resposta.ok) throw new Error(json?.error || 'Não foi possível gravar.');
      return { erro: '', novos: await carregar(mes, true) };
    } catch (e: any) {
      return { erro: e?.message || 'Não foi possível gravar.', novos: null };
    } finally {
      setOcupado(false);
    }
  };

  const avisar = (erroDaGravacao: string, certo: string) => setRecado(erroDaGravacao ? { erro: true, texto: erroDaGravacao } : { erro: false, texto: certo });

  /** Muda a semana selecionada (pedidos por dia, na ordem) e grava: a partir daí o agente não a recalcula. */
  const alterarSemana = async (mudar: (plano: Record<string, number[]>) => void, certo = 'Semana gravada.') => {
    if (!semana) return null;
    const plano: Record<string, number[]> = Object.fromEntries(semana.dias.map((d) => [d.dia, d.pedidos.map((x) => x.numero)]));
    mudar(plano);
    const r = await enviar('semana', 'PUT', { inicio: semana.inicio, dias: plano });
    avisar(r.erro, certo);
    return r.novos;
  };

  const transferir = async (numero: number, codigo: string, de: { inicio: string; dia?: string }, paraInicio: string, paraDia: string) => {
    const r = await enviar('transferir', 'POST', { numero, de, para: { inicio: paraInicio, dia: paraDia } });
    avisar(r.erro, `${codigo} transferido para ${rotuloCurto(paraDia)}.${de.inicio === paraInicio ? '' : ' As duas semanas ficaram gravadas.'}`);
  };

  /** Excluído do dia, o pedido volta para a fila; diz onde o agente o colocou, para não parecer que a exclusão falhou. */
  const excluir = async (numero: number, codigo: string) => {
    if (!dia || !semana) return;
    const novos = await alterarSemana((plano) => { plano[dia.dia] = plano[dia.dia].filter((n) => n !== numero); }, `${codigo} excluído de ${rotuloCurto(dia.dia)}.`);
    const onde = novos?.disponiveis.find((x) => x.numero === numero)?.onde;
    if (onde && onde.inicio !== semana.inicio) {
      setRecado({ erro: false, texto: `${codigo} excluído de ${rotuloCurto(dia.dia)}. Ele voltou para a fila e o agente o colocou na ${onde.nome}.` });
    }
  };

  const voltarAoAutomatico = async () => {
    if (!semana || !window.confirm(`Descartar a ${semana.nome.split(' (')[0]} gravada? As suas edições se perdem e o agente volta a calcular essa semana.`)) return;
    setDiaSel(0);
    const r = await enviar(`semana/${semana.inicio}`, 'DELETE');
    avisar(r.erro, 'A semana voltou a ser calculada pelo agente.');
  };

  const adicionar = (pedido: PedidoDisponivel) => {
    if (!dia || !semana) return;
    // Preso em outra semana gravada: precisa sair de lá (transferência). Senão é só incluir aqui.
    if (pedido.onde?.gravada) void transferir(pedido.numero, pedido.codigo, { inicio: pedido.onde.inicio }, semana.inicio, dia.dia);
    else void alterarSemana((plano) => { plano[dia.dia].push(pedido.numero); }, `${pedido.codigo} adicionado em ${rotuloCurto(dia.dia)}.`);
  };

  const edicao: Edicao | undefined = dados && semana && dia ? {
    semanaInicio: semana.inicio,
    datas: semana.dias.map((d) => d.dia),
    destinos: dados.destinos ?? [],
    ocupado,
    subir: (i, passo) => void alterarSemana((plano) => {
      const lista = plano[dia.dia];
      [lista[i], lista[i + passo]] = [lista[i + passo], lista[i]];
    }, 'Ordem alterada.'),
    transferir: (numero, codigo, paraInicio, paraDia) => void transferir(numero, codigo, { inicio: semana.inicio, dia: dia.dia }, paraInicio, paraDia),
    dividir: (numero, para) => void alterarSemana((plano) => {
      if (!plano[para].includes(numero)) plano[para].push(numero);
    }, 'Pedido dividido em partes iguais.'),
    excluir: (numero, codigo) => void excluir(numero, codigo),
    painelAdicionar: (
      <ProgramacaoIncluirPedido disponiveis={dados.disponiveis} semana={semana} rotuloDoDia={rotuloCurto(dia.dia)} ocupado={ocupado} aoIncluir={adicionar} />
    ),
  } : undefined;

  const dataSel = dia?.dia ?? diaDoCorteSeparado?.corte ?? '';
  const periodo = periodoEscolhido ?? { de: dataSel, ate: dataSel };

  /** Manda o serviço buscar tudo de novo no Nomus, espera terminar (até 15 min) e recarrega a programação e o andamento da fábrica. */
  const atualizarDoNomus = async () => {
    if (atualizando) return;
    setAtualizando(true);
    setRecado(null);
    const pedir = async (caminho: string, method: 'GET' | 'POST') => {
      const r = await fetch(`/api/dashboard/programacao/${caminho}`, { method, credentials: 'include' });
      const corpo = await r.json().catch(() => null);
      if (!r.ok) throw new Error(corpo?.error || `Não foi possível atualizar (erro ${r.status}). Se a intranet acabou de ser atualizada, espere um minuto e tente de novo.`);
      return corpo;
    };
    const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const lerFabrica = async () => {
      const r = await fetch('/api/dashboard/programacao/andamento-pedidos', { credentials: 'include' });
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json() as Promise<{ pedidos: Record<number, AndamentoDoPedido>; atualizadoEm?: string }>;
    };
    try {
      const { apontamento } = await pedir('atualizar-nomus', 'POST');
      // O Apontamento relê o Nomus por conta própria: guarda a hora do retrato de antes para saber quando ele trocar.
      const antes = (await lerFabrica().catch(() => null))?.atualizadoEm;
      const limite = Date.now() + 15 * 60_000;
      let estado: any = null;
      let falhas = 0;
      do {
        await dormir(3000);
        if (!telaAberta.current) return;
        // Uma falha passageira (a intranet reiniciando, rede) não derruba a espera: só desiste depois de 10 seguidas.
        try {
          estado = await pedir('atualizacao', 'GET');
          falhas = 0;
        } catch (e) {
          if (++falhas >= 10) throw e;
          estado = { rodando: true };
        }
      } while (estado?.rodando && Date.now() < limite);
      if (!telaAberta.current) return;
      await carregar(mes, true);

      // Status (cores): espera até 3 min o Apontamento terminar a leitura dele.
      let fab: Awaited<ReturnType<typeof lerFabrica>> | null = null;
      const fimDaEspera = Date.now() + 3 * 60_000;
      for (;;) {
        fab = await lerFabrica().catch(() => null);
        if (fab && (!apontamento || !antes || fab.atualizadoEm !== antes)) break;
        if (Date.now() > fimDaEspera || !telaAberta.current) break;
        await dormir(5000);
      }
      if (!telaAberta.current) return;
      if (fab) setFabrica({ pedidos: fab.pedidos, falhou: false, atualizadoEm: fab.atualizadoEm });
      setRodada((r) => r + 1);
      const statusAtualizou = Boolean(fab) && Boolean(apontamento) && (!antes || fab?.atualizadoEm !== antes);
      setRecado(estado?.rodando
        ? { erro: true, texto: 'A atualização do Nomus ainda está rodando. Clique em Atualizar de novo daqui a pouco.' }
        : estado?.aviso ? { erro: true, texto: estado.aviso }
        : !statusAtualizou ? { erro: true, texto: 'Programação atualizada com o Nomus, mas o Apontamento ainda não terminou de atualizar o status (as cores). Clique em Atualizar de novo daqui a pouco.' }
        : { erro: false, texto: 'Programação e status atualizados com o Nomus.' });
    } catch (e: any) {
      if (telaAberta.current) setRecado({ erro: true, texto: e?.message || 'Não foi possível atualizar.' });
    } finally {
      if (telaAberta.current) setAtualizando(false);
    }
  };

  const gerarRelatorio = async () => {
    setGerando(true);
    setRecado(null);
    try {
      const resposta = await fetch(`/api/dashboard/programacao/relatorio/pdf?inicio=${periodo.de}&fim=${periodo.ate}`, { credentials: 'include' });
      if (!resposta.ok) throw new Error((await resposta.json().catch(() => null))?.error || 'Não foi possível gerar o relatório.');
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `programacao-${periodo.de === periodo.ate ? periodo.de : `${periodo.de}-a-${periodo.ate}`}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setRecado({ erro: true, texto: e?.message || 'Não foi possível gerar o relatório.' });
    } finally {
      setGerando(false);
    }
  };

  const salvarRegras = (regras: RegrasProgramacao | null) =>
    (regras ? enviar('regras', 'PUT', { regras }) : enviar('regras', 'DELETE')).then((r) => r.erro);

  if (!abasPermitidas.length) return <p role="alert" className="rounded-xl bg-white p-6 text-sm text-[#66635d] ring-1 ring-black/[0.07]">Você não tem nenhuma visão da Programação PCP liberada. Peça ao administrador.</p>;

  return (
    <div className="space-y-4 pb-12 text-[#141414]">
      {/* Na impressão o fundo não sai, por isso o texto volta a ser escuro. */}
      <header className="relative overflow-hidden rounded-2xl bg-[#141414] px-5 py-4 print:bg-transparent print:p-0">
        <FundoDoCabecalho />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <ChartNoAxesCombined className="hidden h-9 w-9 shrink-0 text-yellow-400 sm:block print:hidden" strokeWidth={2.25} aria-hidden="true" />
          <div>
          <h1 className="text-xl font-bold leading-tight tracking-tight text-white print:text-[#141414]">Programação PCP</h1>
          <p className="mt-0.5 text-[11px] text-neutral-400 print:text-[#66635d]">
            Carteira do Nomus{dados?.ultimaSync ? ` sincronizada em ${new Date(dados.ultimaSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}. Nada é escrito no Nomus.
            {fabrica.atualizadoEm ? ` Status lido do Apontamento (dados de ${new Date(fabrica.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}).` : ''}
          </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <label className="flex items-center rounded-lg bg-[#1f1f1f] pl-3 text-white ring-1 ring-white/15 transition hover:bg-[#2b2b2b]">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            <select value={mes} onChange={(e) => setMes(e.target.value)} className="cursor-pointer appearance-none bg-transparent py-2 pl-2 pr-9 text-xs font-semibold [&>option]:text-[#141414]" aria-label="Mês da programação">
              {meses.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <ChevronDown className="pointer-events-none -ml-7 mr-3 h-4 w-4 shrink-0" aria-hidden="true" />
          </label>
          <button type="button" onClick={() => void atualizarDoNomus()} disabled={atualizando || carregando} title="Busca os pedidos de novo no Nomus e recalcula a programação (pode levar alguns minutos)" className="inline-flex items-center gap-1.5 rounded-lg bg-yellow-400 px-3 py-2 text-xs font-bold text-[#141414] transition hover:bg-yellow-300 active:scale-[0.97] disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${atualizando || carregando ? 'animate-spin' : ''}`} aria-hidden="true" /> {atualizando ? 'Buscando no Nomus…' : carregando ? 'Atualizando…' : 'Atualizar'}
          </button>
          {aba === 'programacao' && (
          <>
          <button type="button" onClick={() => setVerRegras(true)} disabled={!dados} className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f1f1f] px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-[#2b2b2b] active:scale-[0.97] disabled:opacity-40">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Regras
          </button>
          <button type="button" onClick={() => window.print()} disabled={!dados} className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f1f1f] px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-[#2b2b2b] active:scale-[0.97] disabled:opacity-40">
            <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
          </button>
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#1f1f1f] py-0.5 pl-3 pr-0.5 ring-1 ring-white/15">
            {([['de', 'De'], ['ate', 'até']] as const).map(([campo, rotulo]) => (
              <label key={campo} className="flex items-center gap-1.5 text-xs font-medium text-neutral-400">
                {rotulo}
                <input type="date" value={periodo[campo]} onChange={(e) => setPeriodoEscolhido({ ...periodo, [campo]: e.target.value })} className="rounded-xl bg-transparent px-1 py-1 text-xs font-semibold text-white [color-scheme:dark] hover:bg-white/10" />
              </label>
            ))}
            <button type="button" onClick={() => void gerarRelatorio()} disabled={!periodo.de || !periodo.ate || gerando} className="inline-flex items-center gap-1.5 rounded-xl bg-yellow-400 px-3 py-1.5 text-xs font-bold text-[#141414] transition hover:bg-yellow-300 active:scale-[0.97] disabled:opacity-50">
              {gerando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />} Gerar relatório completo
            </button>
          </div>
          </>
          )}
        </div>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 print:hidden" role="tablist">
        {abasPermitidas.map(([id, nome, Icone]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold transition active:scale-[0.97] ${aba === id ? 'bg-[#141414] text-white shadow-lg' : 'bg-white text-[#33322f] ring-1 ring-black/[0.06] hover:bg-[#f9f9f8]'}`}>
            <Icone className={`h-4 w-4 ${aba === id ? 'text-yellow-400' : ''}`} aria-hidden="true" /> {nome}
          </button>
        ))}
      </div>

      {dados && aba === 'cancelados' && <ProgramacaoCancelados semanas={dados.semanas} />}

      {aba === 'agente' && <ProgramacaoAgente aoMudar={() => void carregar(mes, true)} />}

      {aba === 'impressas' && <ProgramacaoOrdensImpressas dados={dados} />}

      {aba === 'listas' && <ProgramacaoListas dados={dados} fabrica={fabrica} />}

      {p && aba === 'programacao' && (
        <p className="text-[11px] leading-relaxed text-[#66635d]">
          {[
            'capacidade cheia todo dia',
            `referência de ${num(p.bobinaKgPorSemana / 1000)} t de bobina por semana`,
            `até ${num(p.maximoAntigos * 100)}% antigos (antes de ${dataBr(p.dataDeCorte)})`,
            `mínimo ${num(p.minimoComRecebivel * 100)}% com recebível`,
            ...SETORES.map((s) => `${s.nome} ${num(p.capacidadeDiaria[s.id])} m/dia`),
            `material +${num(p.margemDeMaterial * 100)}%`,
          ].join(' · ')}
        </p>
      )}

      {erro && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
        </div>
      )}

      {carregando && !dados && (
        <div className="flex items-center gap-2 rounded-xl bg-white px-4 py-6 text-sm text-[#66635d]">
          <Loader2 className="h-5 w-5 animate-spin text-[#141414]" aria-hidden="true" /> Calculando a programação com a carteira do Nomus...
        </div>
      )}

      {dados && aba === 'material' && (
        <ProgramacaoVisaoGeral
          key={dados.mes}
          dados={dados}
          nomeDoMes={meses.find((m) => m.id === dados.mes)?.nome ?? dados.mes}
          aoAbrirSemana={(i) => { setSemanaSel(i); setDiaSel(0); setPeriodoEscolhido(null); abrir('programacao'); }}
        />
      )}

      {dados && aba === 'calendario' && (
        <ProgramacaoCalendario
          key={dados.mes}
          dados={dados}
          nomeDoMes={meses.find((m) => m.id === dados.mes)?.nome ?? dados.mes}
          meses={meses.map((m) => m.id)}
          posicao={calendario}
          aoMudar={setCalendario}
          aoMudarMes={setMes}
          aoAbrirDia={(semanaDoDia, diaAberto) => {
            setSemanaSel(semanaDoDia);
            setDiaSel(diaAberto);
            setDestaque(null);
            setPeriodoEscolhido(null);
            abrir('programacao');
            // a tabela do dia fica lá embaixo: leva a tela até ela
            setTimeout(() => document.getElementById('programacao-diaria')?.scrollIntoView({ block: 'start' }), 50);
          }}
        />
      )}

      {dados && aba === 'resumo' && (
        <ProgramacaoResumo
          dados={dados}
          semanaSel={semanaSel}
          diaSel={diaSel}
          aoEscolher={(s, d) => { setSemanaSel(s); setDiaSel(d); setPeriodoEscolhido(null); setDestaque(null); }}
          fabrica={fabrica}
        />
      )}

      {dados && aba === 'status' && (
        <>
          <ProgramacaoBusca dados={dados} meses={meses} aoEscolher={irAoPedido} />
          <ProgramacaoStatus
            dados={dados}
            semanaSel={semanaSel}
            diaSel={diaSel}
            aoEscolher={(s, d) => { setSemanaSel(s); setDiaSel(d); setPeriodoEscolhido(null); setDestaque(null); }}
            fabrica={fabrica}
            destaque={destaque}
          />
        </>
      )}

      {dados && aba === 'programacao' && (
        <>
          <ProgramacaoBusca dados={dados} meses={meses} aoEscolher={irAoPedido} />
          <Painel colunas="lg:grid-cols-4">
            <Indicador rotulo="Pedidos programados no mês" valor={num(totalMes.pedidos)} detalhe={`${dados.semanas.length} semanas · ${num(totalMes.m2)} m² de telha`} />
            <Indicador rotulo="Bobina programada" valor={`${num(totalMes.bobinaKg / 1000, 1)} t`} detalhe={`carteira: ${num(dados.carteira.bobinaKg / 1000, 1)} t em ${dados.carteira.pedidos} pedidos`} />
            <Indicador rotulo="A receber na entrega" valor={moeda(totalMes.aReceber)} detalhe="dos pedidos programados no mês" />
            <Indicador rotulo="Logística estimada" valor={moeda(totalMes.diesel)} detalhe={`${totalMes.viagens} viagens · ${num(totalMes.km)} km · pedágio pendente`} />
          </Painel>
          {dados.carteira.sobraPedidos > 0 && (
            <p className="text-xs text-[#66635d]">
              Ficam para depois: <b>{dados.carteira.sobraPedidos} pedidos</b> ({num(dados.carteira.sobraBobinaKg / 1000, 1)} t de bobina).
              {dados.semanasOcultas.length > 0 && ` Semanas encerradas não aparecem (${dados.semanasOcultas.join(', ')}).`}
            </p>
          )}

          {dados.semanas.length === 0 && (
            <Cartao><p className="text-sm text-[#66635d]">Não há semanas a programar neste mês (as semanas encerradas não são recalculadas).</p></Cartao>
          )}

          {dados.semanas.length > 0 && (
            <nav className="flex gap-1 overflow-x-auto rounded-xl bg-[#e9e8e4] p-1 print:hidden" aria-label="Semanas">
              {dados.semanas.map((s, i) => {
                const concluida = producaoConcluida(s.dias.flatMap((d) => d.pedidos), fabrica.pedidos);
                const claro = i === semanaSel ? (concluida ? 'text-white/80' : 'text-neutral-300') : 'text-[#66635d]';
                return (
                <button
                  key={s.nome}
                  type="button"
                  aria-pressed={i === semanaSel}
                  onClick={() => { setSemanaSel(i); setDiaSel(0); setRecado(null); setPeriodoEscolhido(null); setDestaque(null); }}
                  className={`min-w-[190px] flex-1 shrink-0 rounded-lg px-4 py-2 text-left text-sm transition-colors ${concluida ? (i === semanaSel ? 'bg-[#15803d] text-white' : 'bg-[#d5f0de] hover:bg-[#c5e9d1]') : i === semanaSel ? 'bg-[#141414] text-white' : 'hover:bg-white/70'}`}
                >
                  <span className="flex items-center gap-2">
                    <b>{s.nome.split(' (')[0]}</b>
                    {(concluida || s.emAndamento || s.salva) && (
                      <span className={`flex items-center gap-1 text-[11px] font-medium ${claro}`}>
                        {concluida ? <CircleCheck size={12} aria-hidden="true" /> : <i className={`h-1.5 w-1.5 rounded-full ${s.emAndamento ? 'bg-yellow-400' : 'bg-[#16a34a]'}`} aria-hidden="true" />}
                        {concluida ? 'produção concluída' : [s.salva && 'gravada', s.emAndamento && 'em andamento'].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className={`block text-xs ${i === semanaSel ? (concluida ? 'text-white/80' : 'text-neutral-400') : 'text-[#66635d]'}`}>{s.nome.match(/\((.*)\)/)?.[1]} · {s.pedidos.length} ped · {num(s.ocupacao)}%</span>
                </button>
                );
              })}
            </nav>
          )}

          {semana && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(20,20,20,0.05)] px-5 py-3 text-sm">
                <p>
                  {semana.salva ? (
                    <><b>Semana gravada</b>{semana.salva.por ? ` por ${semana.salva.por}` : ''} em {new Date(semana.salva.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. O agente não muda mais os pedidos dela; você continua editando na tabela do dia.</>
                  ) : (
                    <><b>Calculada pelo agente</b>: cada pedido fica no seu dia, e pedido novo liberado entra onde houver espaço. Grave para fechar a semana (qualquer edição na tabela do dia também grava).</>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {ocupado && <Loader2 className="h-4 w-4 animate-spin text-[#141414]" aria-label="Gravando" />}
                  {semana.salva ? (
                    <button type="button" onClick={() => void voltarAoAutomatico()} disabled={ocupado} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 font-semibold hover:bg-neutral-50 disabled:opacity-50">
                      <Undo2 className="h-4 w-4" aria-hidden="true" /> Voltar ao automático
                    </button>
                  ) : (
                    <button type="button" onClick={() => void alterarSemana(() => {})} disabled={ocupado} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f7a45] px-3 py-2 font-bold text-white hover:bg-[#0c6438] disabled:opacity-50">
                      <Save className="h-4 w-4" aria-hidden="true" /> Gravar semana
                    </button>
                  )}
                </div>
              </div>
              <Painel colunas="lg:grid-cols-5">
                <Indicador rotulo="Pedidos" valor={num(semana.pedidos.length)} detalhe={`${semana.novos} novos · ${semana.antigos} antigos`} />
                <Indicador rotulo="Antigos" valor={`${pct(semana.antigos, semana.pedidos.length)}%`} detalhe={`meta: até ${num((p?.maximoAntigos ?? 0.3) * 100)}%`} alerta={pct(semana.antigos, semana.pedidos.length) > (p?.maximoAntigos ?? 0.3) * 100} />
                <Indicador rotulo="Com recebível" valor={`${pct(semana.comRecebivel, semana.pedidos.length)}%`} detalhe={`${semana.comRecebivel} de ${semana.pedidos.length} · meta ${num((p?.minimoComRecebivel ?? 0.7) * 100)}%`} alerta={semana.comRecebivel / Math.max(1, semana.pedidos.length) < (p?.minimoComRecebivel ?? 0.7) - 1e-9} />
                <Indicador rotulo="Bobina" valor={`${num(semana.bobinaKg)} kg`} detalhe={`${num(semana.ocupacao, 1)}% das ${num((p?.bobinaKgPorSemana ?? 30000) / 1000)} t · ${num(semana.metrosDeChapa)} m de chapa`} />
                <Indicador rotulo="Telha" valor={`${num(semana.metrosDeTelha)} m²`} detalhe={`${moeda(semana.aReceber)} a receber`} />
              </Painel>

              {semana.avisos.length > 0 && (
                <div className="space-y-1.5 rounded-xl bg-[#fffbea] px-5 py-3 text-sm text-[#6b5200] ring-1 ring-yellow-400/40">
                  {semana.avisos.map((a) => <p key={a} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{a}</p>)}
                </div>
              )}

              <Cartao>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold">A receber por dia</h2>
                  <span className="text-xs text-[#66635d]">saldo dos pedidos, no dia em que a carga sai</span>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="border-b border-[#e6e5e1] text-[11px] text-[#9a978f]">
                      <tr><th className="px-3 py-2">Carga sai em</th><th className="px-3 py-2">Produção de</th><th className="px-3 py-2 text-right">Pedidos com valor</th><th className="px-3 py-2 text-right">A receber</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#efeeeb]">
                      {semana.dias.map((d) => (
                        <tr key={d.dia}>
                          <td className="px-3 py-1.5 font-bold">{nomeDoDia(d.carrega)} {diaCurto(d.carrega)}</td>
                          <td className="px-3 py-1.5 text-[#66635d]">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{d.pedidos.filter((x) => x.aReceberNoDia > 0).length}</td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{moeda(d.aReceber)}</td>
                        </tr>
                      ))}
                      <tr className="bg-[#f7f7f5] font-bold">
                        <td className="px-3 py-2">Total da semana</td><td /><td />
                        <td className="px-3 py-2 text-right tabular-nums text-[#0f7a45]">{moeda(semana.dias.reduce((t, d) => t + d.aReceber, 0))}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Cartao>

              <Cartao>
                <h2 className="text-base font-bold">Capacidade da semana por setor</h2>
                <p className="mb-3 text-xs text-[#66635d]">
                  Metros programados frente à capacidade × {semana.dias.length} dias úteis (sem feriados). O setor perto de 100% é o gargalo.
                  {semana.dias.length > 0 && ` O corte é adiantado em 1 dia útil: a produção desta semana é cortada de ${rotuloCurto(semana.dias[0].corte)} a ${rotuloCurto(semana.dias[semana.dias.length - 1].corte)}. Com folga, corte e pintura adiantam os dias seguintes da mesma semana.`}
                </p>
                <BarrasSetores setores={semana.setores} />
              </Cartao>

              <Cartao>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold"><Package className="h-4 w-4 text-[#141414]" aria-hidden="true" /> Material da semana <span className="text-sm font-medium text-[#66635d]">(com {num((p?.margemDeMaterial ?? 0.1) * 100)}% de segurança)</span></h2>
                  <span className="text-xs text-[#66635d]">sem margem: {num(semana.materiais.bobinaKg)} kg de bobina · não desconta o estoque</span>
                </div>
                <div className="mt-3"><Materiais m={semana.materiaisComMargem} /></div>
              </Cartao>

              <Grupos semana={semana} />

              <div id="programacao-diaria" className="print:hidden" />
              <Cartao className="print:hidden">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold">Programação diária</h2>
                  <span className="text-xs text-[#66635d]">
                    Logística da semana: {logisticaSemana.viagens} viagens · {num(logisticaSemana.km)} km · {moeda(logisticaSemana.diesel)} de diesel · pedágio pendente
                    {logisticaSemana.avaliar > 0 && <b className="text-[#d4162f]"> · {logisticaSemana.avaliar} carga(s) para avaliar transportadora</b>}
                  </span>
                </div>
                <div className="mt-3 flex gap-2 overflow-x-auto p-0.5">
                  {semana.dias.map((d, i) => {
                    const concluido = producaoConcluida(d.pedidos, fabrica.pedidos);
                    return (
                    <React.Fragment key={d.dia}>
                    {corteEmDiaSeparado(d) && (
                      <button
                        type="button"
                        onClick={() => { setDiaSel(-i - 1); setPeriodoEscolhido(null); }}
                        className={`min-w-[170px] flex-1 rounded-xl border px-3 py-2 text-left text-sm ${diaSel === -i - 1 ? 'border-[#b45309] bg-[#fff4d6]' : 'border-dashed border-[#e8c56a] bg-[#fffaf0] hover:border-[#b45309]'}`}
                      >
                        <b className="block">{nomeDoDia(d.corte)} {diaCurto(d.corte)}</b>
                        <span className="block text-[11px] font-semibold text-[#8a5a00]">só corte</span>
                        <span className="block text-xs text-[#66635d]">{d.listaDeCorte?.corte.length ?? 0} pedidos · {num(d.setores.corte.m2)} m</span>
                        <span className="block text-xs text-[#66635d]">forro {num(d.setores.corteForro.m2)} m</span>
                        <span className="block truncate text-[11px] text-[#9a978f]">para {rotuloCurto(d.dia)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setDiaSel(i); setPeriodoEscolhido(null); setDestaque(null); }}
                      className={`min-w-[170px] flex-1 rounded-xl border px-3 py-2 text-left text-sm ${concluido ? `border-[#15803d] bg-[#d5f0de] ${i === diaSel ? 'ring-2 ring-[#15803d]' : ''}` : i === diaSel ? 'border-yellow-400 bg-[#fffbea] ring-1 ring-yellow-400' : 'border-[#e6e5e1] bg-white hover:border-[#c9c7c0]'}`}
                    >
                      <b className="block">{nomeDoDia(d.dia)} {diaCurto(d.dia)}</b>
                      {concluido && <span className="flex items-center gap-1 text-[11px] font-bold text-[#15803d]"><CircleCheck size={12} aria-hidden="true" /> produção concluída</span>}
                      <span className="block text-[11px] font-semibold text-[#8a5a00]">
                        {d.corteNesteDia === undefined ? `corte ${rotuloCurto(d.corte)}` : d.corteNesteDia ? d.corteNesteDia.linhas.corte.length ? `corta ${d.corteNesteDia.linhas.corte.length} ped · ${num(d.corteNesteDia.setores.corte.m2)} m` : 'sem telha para cortar' : 'sem corte neste dia'}
                      </span>
                      <span className="block text-xs text-[#66635d]">produz {d.pedidos.length} ped · {num(d.m2)} m²</span>
                      <span className="block text-xs text-[#66635d]">cola {num(d.setores.colagem.m2)} m · pinta {num(d.setores.pintura.m2)} m</span>
                      <span className="block text-xs font-bold text-[#0f7a45]">a receber {moeda(d.aReceber)}</span>
                      <span className="block truncate text-[11px] text-[#9a978f]">{d.regioes.join(', ')}</span>
                    </button>
                    </React.Fragment>
                    );
                  })}
                </div>
              </Cartao>
              {diaDoCorteSeparado && <div className="print:hidden"><CorteSeparado dia={diaDoCorteSeparado} /></div>}
              {dia && (
                <div className="print:hidden">
                  <Dia key={dia.dia} dia={dia} fabrica={fabrica} margem={p?.margemDeMaterial ?? 0.1} destaque={destaque?.dia === dia.dia ? destaque : undefined} edicao={edicao} visao={{ disponiveis: dados.disponiveis, semanas: dados.semanas, semanaInicio: semana.inicio }} />
                </div>
              )}
              {/* Na impressão saem o corte de sábado e todos os dias da semana. */}
              <div className="hidden space-y-6 print:block">
                {semana.dias.map((d) => (
                  <React.Fragment key={d.dia}>
                    {corteEmDiaSeparado(d) && <CorteSeparado dia={d} />}
                    <Dia dia={d} margem={p?.margemDeMaterial ?? 0.1} />
                  </React.Fragment>
                ))}
              </div>

              <p className="text-[11px] text-[#9a978f]">
                Logística estimada: distância em linha reta × {num(dados.logistica.fatorDeEstrada, 1)} + {dados.logistica.kmUrbanoPorEntregaExtra} km por entrega extra na mesma cidade;
                diesel a {moeda(dados.logistica.precoDiesel)}/l e {num(dados.logistica.kmPorLitro, 1)} km/l (altere em Regras); pedágio pendente até a chave do Google Routes.
                Uma viagem por rota em cada dia de carregamento; a capacidade dos caminhões ainda não está cadastrada.
              </p>
            </>
          )}
        </>
      )}

      {(recado || (ocupado && !verRegras)) && (
        <div role={recado?.erro ? 'alert' : 'status'} className={`fixed bottom-4 left-1/2 z-40 flex w-[min(92vw,560px)] -translate-x-1/2 items-start gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg print:hidden ${recado?.erro ? 'border-red-200 bg-red-50 text-red-800' : 'border-[#e6e5e1] bg-white text-[#141414]'}`}>
          {ocupado ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#141414]" aria-hidden="true" /> : recado?.erro ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : null}
          <span className="flex-1">{ocupado ? 'Gravando…' : recado?.texto}</span>
          {!ocupado && <button type="button" onClick={() => setRecado(null)} aria-label="Fechar aviso"><X className="h-4 w-4" /></button>}
        </div>
      )}

      {permitida('agente') && <ProgramacaoAssistente contexto={aba === 'programacao' && semana && dia ? `semana que começa em ${semana.inicio}, dia ${dia.dia}` : `mês ${mes}`} />}

      {verRegras && dados && (
        <ProgramacaoRegras regras={dados.regras} padrao={dados.regrasPadrao} aoFechar={() => setVerRegras(false)} aoGravar={salvarRegras} />
      )}
    </div>
  );
};

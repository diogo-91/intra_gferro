// Dashboard > Organograma: os departamentos da planta e quem está em cada um. Usado pela tela e pelo servidor.

export type DepartamentoId =
  | 'encarregado'
  | 'corte-forro'
  | 'pintura'
  | 'colagem-eps'
  | 'maquina-eps'
  | 'almoxarifado'
  | 'empilhadeira'
  | 'logistica';

export interface Departamento {
  id: DepartamentoId;
  nome: string;
  cor: string;
}

/** Cores bem distintas entre si: cada departamento é reconhecido de longe na planta. */
export const DEPARTAMENTOS: readonly Departamento[] = [
  { id: 'encarregado', nome: 'Encarregado de Produção', cor: '#facc15' },
  { id: 'corte-forro', nome: 'Corte de telha forro', cor: '#3b82f6' },
  { id: 'pintura', nome: 'Pintura eletrostática', cor: '#ec4899' },
  { id: 'colagem-eps', nome: 'Colagem EPS', cor: '#22c55e' },
  { id: 'maquina-eps', nome: 'Máquina EPS', cor: '#8b5cf6' },
  { id: 'almoxarifado', nome: 'Almoxarifado', cor: '#06b6d4' },
  { id: 'empilhadeira', nome: 'Empilhadeira', cor: '#ef4444' },
  { id: 'logistica', nome: 'Logística', cor: '#f97316' },
];

/** O departamento de quem comanda a produção: fica no alto do organograma. */
export const DEPARTAMENTO_TOPO: DepartamentoId = 'encarregado';

export interface PessoaOrganograma {
  id: string;
  nome: string;
  depto: DepartamentoId;
}

const pessoas = (depto: DepartamentoId, nomes: string[]): PessoaOrganograma[] =>
  nomes.map((nome) => ({ id: `${depto}-${nome.normalize('NFD').replace(/[^\w]+/g, '').toLowerCase()}`, nome, depto }));

/** A organização inicial da fábrica. Só serve de ponto de partida: o que o gestor arrasta fica gravado no servidor. */
export const PESSOAS_PADRAO: readonly PessoaOrganograma[] = [
  ...pessoas('encarregado', ['Julio']),
  ...pessoas('pintura', ['Daniel', 'Benedito', 'Fabiano', 'Charles', 'Gilberto', 'Mario', 'Paulo Cesar']),
  ...pessoas('corte-forro', ['Dory', 'João Pedro', 'Wesle Carvalho']),
  ...pessoas('colagem-eps', ['Edivaldo', 'Rafael', 'Ricardo Nunes', 'Niron', 'Alberto', 'David']),
  ...pessoas('maquina-eps', ['Vinicius', 'Luciano']),
  ...pessoas('logistica', ['João Marcelo', 'Fernando', 'Michel', 'Vando', 'Wilson', 'Paulo', 'Juliano']),
  ...pessoas('almoxarifado', ['Moises']),
  ...pessoas('empilhadeira', ['Halex', 'Lucio']),
];

export interface OrganogramaDados {
  pessoas: PessoaOrganograma[];
  atualizadoEm: string | null;
  atualizadoPor: string | null;
}

export function departamentoValido(valor: unknown): valor is DepartamentoId {
  return typeof valor === 'string' && DEPARTAMENTOS.some((d) => d.id === valor);
}

/** Aplica os movimentos { id, depto } sobre a lista atual. Pessoa desconhecida ou departamento inválido derruba tudo (400). */
export function aplicarMovimentos(atuais: readonly PessoaOrganograma[], movimentos: unknown): PessoaOrganograma[] {
  const invalido = (mensagem: string) => Object.assign(new Error(mensagem), { status: 400 });
  if (!Array.isArray(movimentos) || movimentos.length === 0 || movimentos.length > 500) throw invalido('Informe quem mudou de departamento.');
  const novoDepto = new Map<string, DepartamentoId>();
  for (const m of movimentos) {
    if (!m || typeof m.id !== 'string' || !atuais.some((p) => p.id === m.id)) throw invalido('Funcionário não encontrado no organograma.');
    if (!departamentoValido(m.depto)) throw invalido('Departamento inválido.');
    novoDepto.set(m.id, m.depto);
  }
  return atuais.map((p) => (novoDepto.has(p.id) ? { ...p, depto: novoDepto.get(p.id)! } : { ...p }));
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

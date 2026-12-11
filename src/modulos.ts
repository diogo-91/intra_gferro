import type { TabType } from './types';
import { LOJAS, type LojaId } from './data/vendedorLoja';

export type SubmoduloId = 'vendas:geral' | 'vendas:gestao' | 'vendas:pedidos' | 'vendas:ranking' | `vendas:loja:${LojaId}`;

export interface Submodulo {
  id: SubmoduloId;
  nome: string;
}

export const SUBMODULOS_VENDAS: readonly Submodulo[] = [
  { id: 'vendas:geral', nome: 'Painel de Vendas — visão geral' },
  { id: 'vendas:gestao', nome: 'Gestão' },
  { id: 'vendas:pedidos', nome: 'Todos os pedidos' },
  { id: 'vendas:ranking', nome: 'Ranking de Vendedores' },
  ...LOJAS.map((loja) => ({ id: `vendas:loja:${loja.id}` as SubmoduloId, nome: loja.nome })),
];

export const MODULOS = [
  { id: 'informativos', nome: 'Informativos Internos' },
  { id: 'comunicados', nome: 'Comunicados & Feed' },
  { id: 'documentos', nome: 'Documentos & NRs' },
  { id: 'servicos', nome: 'Meus Chamados' },
  { id: 'qualidade', nome: 'Qualidade — Não conformidades' },
  { id: 'pessoas', nome: 'Diretório de Pessoas / RH' },
  { id: 'chat', nome: 'Chat Interno' },
  { id: 'departamentos', nome: 'Departamentos & Áreas' },
  { id: 'ia-assistente', nome: 'Ideias e Sugestões' },
  { id: 'vendas', nome: 'Dashboard de Vendas', submodulos: SUBMODULOS_VENDAS },
  { id: 'dashboard-pedidos', nome: 'Dashboard de Pedidos' },
  { id: 'dashboard-entregas', nome: 'Dashboard de Entregas' },
  { id: 'dashboard-mapa', nome: 'Dashboard — Mapa de pedidos' },
  { id: 'financeiro', nome: 'Dashboard Financeiro' },
  { id: 'producao', nome: 'Produção' },
  { id: 'dashboard-estoque', nome: 'Dashboard — Estoque (almoxarifado)' },
  { id: 'dashboard-programacao', nome: 'Dashboard — Programação PCP' },
  { id: 'dashboard-organograma', nome: 'Dashboard — Organograma da fábrica' },
  { id: 'dashboard-credix', nome: 'Dashboard — Credix (carteiras, clientes e loja com PIX)' },
  { id: 'dashboard-ordem-servico', nome: 'Dashboard — Ordem de Serviço (cria ordens no Nomus)' },
  { id: 'pedidos', nome: 'Gestão de Pedidos' },
  { id: 'gestao', nome: 'Dashboard de Gestão' },
] as const satisfies ReadonlyArray<{ id: TabType; nome: string; submodulos?: readonly Submodulo[] }>;

export type ModuloId = (typeof MODULOS)[number]['id'];
export const TODOS_MODULOS: ModuloId[] = MODULOS.map((modulo) => modulo.id);
export const TODOS_SUBMODULOS: SubmoduloId[] = MODULOS.flatMap((modulo) => 'submodulos' in modulo ? [...modulo.submodulos] : []).map((submodulo) => submodulo.id);

export function moduloValido(valor: unknown): valor is ModuloId {
  return typeof valor === 'string' && TODOS_MODULOS.includes(valor as ModuloId);
}

export function submoduloValido(valor: unknown): valor is SubmoduloId {
  return typeof valor === 'string' && TODOS_SUBMODULOS.includes(valor as SubmoduloId);
}

export function submoduloLojaVendas(lojaId: LojaId): SubmoduloId {
  return `vendas:loja:${lojaId}`;
}

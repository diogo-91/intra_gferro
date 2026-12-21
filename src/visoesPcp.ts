import { SUBMODULOS_PCP, type SubmoduloId } from './modulos';

// Visões da Programação PCP: o que cada pedido ao servidor exige, e o acesso de quem já tinha o módulo inteiro.

export const VISOES_PCP: SubmoduloId[] = SUBMODULOS_PCP.map((s) => s.id);

/** Quais visões servem para a rota: basta o usuário ter uma delas. */
export function visoesDaRota(metodo: string, caminho: string): SubmoduloId[] {
  const rota = caminho.split('?')[0].replace(/^\/api\/dashboard\/programacao/, '').replace(/\/+$/, '');
  // Dados que toda visão usa.
  if (rota === '' || rota === '/atualizar-nomus' || rota === '/atualizacao' || rota === '/andamento-pedidos') return VISOES_PCP;
  if (rota.startsWith('/assistente') || rota.startsWith('/agente') || rota.startsWith('/rolagem')) return ['pcp:agente'];
  // A lista de ordens também alimenta a O.S. das Listas; marcar como impressa é só da aba Ordens impressas.
  if (rota.startsWith('/ordens-impressas')) return metodo.toUpperCase() === 'GET' ? ['pcp:impressas', 'pcp:listas'] : ['pcp:impressas'];
  if (rota.startsWith('/listas')) return ['pcp:listas'];
  // Relatório em PDF, edição da semana, transferência e regras: ficam com a Programação.
  return ['pcp:programacao'];
}

/** Quem já tinha a Programação PCP antes da divisão em visões continua vendo tudo até o administrador escolher. */
export function comVisoesLegadas<T extends { modulos: string[]; submodulos?: SubmoduloId[] }>(usuario: T): T {
  const atuais = usuario.submodulos ?? [];
  if (!usuario.modulos.includes('dashboard-programacao') || atuais.some((s) => s.startsWith('pcp:'))) return usuario;
  return { ...usuario, submodulos: [...atuais, ...VISOES_PCP] };
}

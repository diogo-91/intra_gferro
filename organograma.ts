// Dashboard > Organograma (servidor): guarda em qual departamento cada funcionário está.
//
// Persistência simples em arquivo JSON, igual aos outros módulos (este app não tem banco de dados).
// Só o que o gestor arrastou fica gravado; sem arquivo, vale a organização inicial (src/organograma.ts).

import { readFile, writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { PESSOAS_PADRAO, aplicarMovimentos, type OrganogramaDados, type PessoaOrganograma } from './src/organograma';

const ARQUIVO = path.join(process.cwd(), 'data', 'organograma.json');

const padrao = (): OrganogramaDados => ({ pessoas: PESSOAS_PADRAO.map((p) => ({ ...p })), atualizadoEm: null, atualizadoPor: null });

let cache: OrganogramaDados | null = null;

async function carregar(): Promise<OrganogramaDados> {
  if (cache) return cache;
  try {
    const salvo = JSON.parse(await readFile(ARQUIVO, 'utf-8')) as OrganogramaDados;
    // Quem foi acrescentado ao padrão depois do último arquivo entra no departamento inicial; quem não existe mais sai.
    const porId = new Map<string, PessoaOrganograma>((salvo.pessoas ?? []).map((p) => [p.id, p]));
    cache = { ...salvo, pessoas: PESSOAS_PADRAO.map((p) => ({ ...(porId.get(p.id) ?? p), nome: p.nome })) };
  } catch {
    cache = padrao();
  }
  return cache;
}

async function persistir(dados: OrganogramaDados): Promise<OrganogramaDados> {
  cache = dados;
  await mkdir(path.dirname(ARQUIVO), { recursive: true });
  await writeFile(ARQUIVO, JSON.stringify(dados, null, 2), 'utf-8');
  return dados;
}

export const lerOrganograma = () => carregar();

export async function gravarOrganograma(movimentos: unknown, por: string): Promise<OrganogramaDados> {
  const atual = await carregar();
  return persistir({ pessoas: aplicarMovimentos(atual.pessoas, movimentos), atualizadoEm: new Date().toISOString(), atualizadoPor: por });
}

export async function restaurarOrganograma(por: string): Promise<OrganogramaDados> {
  return persistir({ ...padrao(), atualizadoEm: new Date().toISOString(), atualizadoPor: por });
}

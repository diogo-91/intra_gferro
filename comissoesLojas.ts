// Dashboard > Financeiro > Comissões > Planilhas das lojas (servidor): guarda em data/comissoes-lojas.json o que o
// administrador enviou pela tela. O envio substitui tudo o que havia (o banco local é a fonte).

import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { validarDados, type DadosComissoesLojas } from './src/comissoesLojas';

export interface Guardado {
  dados: DadosComissoesLojas;
  enviadoPor: string;
  enviadoEm: string;
}

const ARQUIVO = path.join(process.cwd(), 'data', 'comissoes-lojas.json');

export async function lerComissoesLojas(arquivo = ARQUIVO): Promise<Guardado | null> {
  try {
    return JSON.parse(await readFile(arquivo, 'utf8')) as Guardado;
  } catch (error: any) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function salvarComissoesLojas(bruto: unknown, por: string, arquivo = ARQUIVO): Promise<Guardado> {
  const guardado: Guardado = { dados: validarDados(bruto), enviadoPor: por, enviadoEm: new Date().toISOString() };
  await mkdir(path.dirname(arquivo), { recursive: true });
  // Grava ao lado e troca de uma vez: uma queda no meio não deixa o arquivo pela metade.
  await writeFile(`${arquivo}.novo`, JSON.stringify(guardado), 'utf8');
  await rename(`${arquivo}.novo`, arquivo);
  return guardado;
}

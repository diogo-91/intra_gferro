// Quem marcou cada ordem de serviço como impressa (Programação PCP > Ordens impressas). Fica em data/, que
// sobrevive ao deploy.

import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import type { MarcaDeImpressa } from './src/utils/ordensImpressas';

const arquivo = () => process.env.ORDENS_IMPRESSAS_ARQUIVO || path.join(process.cwd(), 'data', 'ordens-impressas.json');

export async function lerImpressas(): Promise<Record<string, MarcaDeImpressa>> {
  try {
    return JSON.parse(await readFile(arquivo(), 'utf-8'));
  } catch (erro: any) {
    // Arquivo estragado não pode virar "nada impresso": a próxima gravação apagaria as marcas.
    if (erro?.code === 'ENOENT') return {};
    throw Object.assign(new Error('Não foi possível ler as ordens impressas (data/ordens-impressas.json).'), { status: 500 });
  }
}

let gravacao: Promise<unknown> = Promise.resolve();

/** Marca (ou desmarca) uma ordem. As gravações entram em fila: dois cliques juntos não se apagam. */
export function marcarImpressa(idOrdem: unknown, impressa: unknown, por: string): Promise<MarcaDeImpressa | null> {
  const id = Number(idOrdem);
  if (!Number.isInteger(id) || id <= 0) return Promise.reject(Object.assign(new Error('Ordem inválida.'), { status: 400 }));
  if (typeof impressa !== 'boolean') return Promise.reject(Object.assign(new Error('Informe se a ordem foi impressa.'), { status: 400 }));
  const proxima = gravacao.then(async () => {
    const marcas = await lerImpressas();
    if (impressa) marcas[id] = { em: new Date().toISOString(), por };
    else delete marcas[id];
    await mkdir(path.dirname(arquivo()), { recursive: true });
    await writeFile(`${arquivo()}.tmp`, JSON.stringify(marcas), 'utf-8');
    await rename(`${arquivo()}.tmp`, arquivo());
    return marcas[id] ?? null;
  });
  gravacao = proxima.catch(() => undefined);
  return proxima;
}

// Dashboard > Programação de produção (servidor): a programação do agente de PCP, calculada pelo serviço "nomus-local"
// (rota /api/programacao, regras em conhecimento/11-programacao-semanal.md de lá). As edições do PCP (semana gravada e
// regras) são gravadas no banco do serviço; o Nomus não é alterado. Endereço e senha do serviço são os mesmos de
// "Pedidos em aberto (PCP)": PEDIDOS_PCP_URL e PEDIDOS_PCP_TOKEN.
import type { ProgramacaoDoMes } from './src/programacaoProducao';

const TEMPO_LIMITE_MS = 60_000;

async function chamarServico(caminho: string, corpo?: unknown): Promise<any> {
  const base = (process.env.PEDIDOS_PCP_URL || 'http://127.0.0.1:3300').replace(/\/+$/, '');
  const cabecalhos: Record<string, string> = { Accept: 'application/json' };
  const token = (process.env.PEDIDOS_PCP_TOKEN || '').trim();
  if (token) cabecalhos['X-Pedidos-Token'] = token;
  if (corpo !== undefined) {
    cabecalhos['Content-Type'] = 'application/json';
    cabecalhos['X-Pedidos'] = '1'; // marca exigida pelo serviço nas rotas de escrita
  }
  let resposta: Response;
  try {
    resposta = await fetch(`${base}${caminho}`, {
      method: corpo === undefined ? 'GET' : 'POST',
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
  } catch {
    throw Object.assign(new Error('O serviço de pedidos (PCP) não respondeu. A programação é calculada por ele com a carteira do Nomus: confira se o serviço "pedidos-pcp" está no ar.'), { status: 502 });
  }
  const dados: any = await resposta.json().catch(() => null);
  if (resposta.status === 400) throw Object.assign(new Error(dados?.erro || 'Pedido inválido.'), { status: 400 });
  if (resposta.status === 401) throw Object.assign(new Error('A senha entre a intranet e o serviço de pedidos (PEDIDOS_PCP_TOKEN) não confere.'), { status: 502 });
  if (resposta.status === 404 || resposta.status === 405) throw Object.assign(new Error('O serviço de pedidos (PCP) ainda não tem esta função: implante a versão nova dele.'), { status: 502 });
  if (!resposta.ok || !dados) throw Object.assign(new Error(dados?.erro || `O serviço de pedidos (PCP) respondeu ${resposta.status}.`), { status: 502 });
  return dados;
}

export async function lerProgramacaoDoMes(mes: string): Promise<ProgramacaoDoMes> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw Object.assign(new Error('Mês inválido.'), { status: 400 });
  return chamarServico(`/api/programacao?mes=${mes}`);
}

/** Grava a semana como o PCP montou: dias = { "AAAA-MM-DD": [número do pedido, ...] }. */
export function gravarSemana(inicio: unknown, dias: unknown, por: string) {
  return chamarServico('/api/programacao/semana', { inicio, dias, por });
}

/** Descarta a semana gravada (volta a ser calculada pelo agente). */
export function descartarSemana(inicio: string) {
  return chamarServico('/api/programacao/semana', { inicio, acao: 'excluir' });
}

/** Transfere um pedido para outro dia (mesma semana ou outra); as semanas envolvidas ficam gravadas. */
export function transferirPedido(numero: unknown, de: unknown, para: unknown, por: string) {
  return chamarServico('/api/programacao/semana', { acao: 'transferir', numero, de, para, por });
}

export function gravarRegras(regras: unknown, por: string) {
  return chamarServico('/api/programacao/regras', { regras, por });
}

export function restaurarRegras() {
  return chamarServico('/api/programacao/regras', { acao: 'padrao' });
}

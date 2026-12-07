// Dashboard > Programação de produção (servidor): a proposta do agente de PCP, calculada pelo serviço "nomus-local"
// (rota /api/programacao, regras em conhecimento/11-programacao-semanal.md de lá). Só leitura: nada é gravado aqui nem
// no Nomus. Endereço e senha do serviço são os mesmos de "Pedidos em aberto (PCP)": PEDIDOS_PCP_URL e PEDIDOS_PCP_TOKEN.
import type { ProgramacaoDoMes } from './src/programacaoProducao';

const TEMPO_LIMITE_MS = 60_000;

export async function lerProgramacaoDoMes(mes: string): Promise<ProgramacaoDoMes> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw Object.assign(new Error('Mês inválido.'), { status: 400 });
  const base = (process.env.PEDIDOS_PCP_URL || 'http://127.0.0.1:3300').replace(/\/+$/, '');
  const cabecalhos: Record<string, string> = { Accept: 'application/json' };
  const token = (process.env.PEDIDOS_PCP_TOKEN || '').trim();
  if (token) cabecalhos['X-Pedidos-Token'] = token;
  let resposta: Response;
  try {
    resposta = await fetch(`${base}/api/programacao?mes=${mes}`, { headers: cabecalhos, signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
  } catch {
    throw Object.assign(new Error('O serviço de pedidos (PCP) não respondeu. A programação é calculada por ele com a carteira do Nomus: confira se o serviço "pedidos-pcp" está no ar.'), { status: 502 });
  }
  const corpo: any = await resposta.json().catch(() => null);
  if (resposta.status === 400) throw Object.assign(new Error(corpo?.erro || 'Mês inválido.'), { status: 400 });
  if (resposta.status === 401) throw Object.assign(new Error('A senha entre a intranet e o serviço de pedidos (PEDIDOS_PCP_TOKEN) não confere.'), { status: 502 });
  if (resposta.status === 404) throw Object.assign(new Error('O serviço de pedidos (PCP) ainda não tem a programação: implante a versão nova dele.'), { status: 502 });
  if (!resposta.ok || !corpo) throw Object.assign(new Error(`O serviço de pedidos (PCP) respondeu ${resposta.status}.`), { status: 502 });
  return corpo as ProgramacaoDoMes;
}

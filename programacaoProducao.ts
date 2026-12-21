// Dashboard > Programação de produção (servidor): a programação do agente de PCP, calculada pelo serviço "nomus-local"
// (rota /api/programacao, regras em conhecimento/11-programacao-semanal.md de lá). As edições do PCP (semana gravada e
// regras) são gravadas no banco do serviço; o Nomus não é alterado. Endereço e senha do serviço são os mesmos de
// "Pedidos em aberto (PCP)": PEDIDOS_PCP_URL e PEDIDOS_PCP_TOKEN.
import { corteEmDiaSeparado } from './src/programacaoProducao';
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
  if (resposta.status === 409) throw Object.assign(new Error(dados?.erro || 'Já há uma atualização em andamento.'), { status: 409 });
  // 404 com mensagem própria (ex.: pergunta ao assistente que se perdeu) passa como veio; o 404 genérico é serviço desatualizado.
  if (resposta.status === 404 && dados?.erro && dados.erro !== 'Não encontrado.') throw Object.assign(new Error(dados.erro), { status: 404 });
  if (resposta.status === 404 || resposta.status === 405) throw Object.assign(new Error('O serviço de pedidos (PCP) ainda não tem esta função: implante a versão nova dele.'), { status: 502 });
  if (!resposta.ok || !dados) throw Object.assign(new Error(dados?.erro || `O serviço de pedidos (PCP) respondeu ${resposta.status}.`), { status: 502 });
  return dados;
}

/** Pede ao serviço que busque tudo de novo no Nomus (sincronização + cálculo de materiais). Responde na hora; roda em segundo plano. */
export async function iniciarAtualizacaoDoNomus(): Promise<void> {
  try {
    await chamarServico('/api/atualizar', {});
  } catch (erro: any) {
    if (erro?.status !== 409) throw erro; // 409 = já havia uma rodando: a tela só acompanha
  }
}

/** Andamento da atualização: { rodando, etapa, aviso, ultimaBoa: { finalizadoEm }, ... }. */
export const lerAtualizacaoDoNomus = (): Promise<any> => chamarServico('/api/atualizacao');

// Assistente de IA (Grok) do serviço, usado como agente de PCP na tela. A resposta leva até alguns minutos: o envio
// devolve um número na hora e a tela pergunta o andamento.
export const estadoDoAssistente = (): Promise<any> => chamarServico('/api/assistente/estado');
export const perguntarAoAssistente = (mensagens: unknown): Promise<{ id: string }> => chamarServico('/api/assistente', { mensagens });
export function andamentoDaPergunta(id: string): Promise<any> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Object.assign(new Error('Pergunta inválida.'), { status: 400 });
  return chamarServico(`/api/assistente/pergunta/${id}`);
}

// Agente autônomo (o Grok escolhe o dia dos pedidos que esperam vaga): situação, histórico e liga/desliga.
export const lerAgente = (): Promise<any> => chamarServico('/api/programacao/agente');
export function comandarAgente(acao: unknown, por: string): Promise<any> {
  if (acao !== 'ligar' && acao !== 'desligar' && acao !== 'rodar') throw Object.assign(new Error('Ação inválida.'), { status: 400 });
  return chamarServico('/api/programacao/agente', { acao, por });
}

// Rolagem automática (o que não entrou em produção no dia vai para o próximo dia aberto): situação, histórico e comandos.
export const lerRolagem = (): Promise<any> => chamarServico('/api/programacao/rolagem');
export function comandarRolagem(acao: unknown, por: string): Promise<any> {
  if (acao !== 'ligar' && acao !== 'desligar' && acao !== 'rodar' && acao !== 'simular') throw Object.assign(new Error('Ação inválida.'), { status: 400 });
  return chamarServico('/api/programacao/rolagem', { acao, por });
}

export async function lerProgramacaoDoMes(mes: string): Promise<ProgramacaoDoMes> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw Object.assign(new Error('Mês inválido.'), { status: 400 });
  return chamarServico(`/api/programacao?mes=${mes}`);
}

/** Mês da semana de uma data (a semana pertence ao mês da segunda-feira). */
function mesDaSemana(data: string): string {
  const invalida = () => Object.assign(new Error('Escolha datas válidas.'), { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw invalida();
  const segunda = new Date(`${data}T12:00:00Z`);
  if (Number.isNaN(segunda.getTime()) || segunda.toISOString().slice(0, 10) !== data) throw invalida();
  segunda.setUTCDate(segunda.getUTCDate() - ((segunda.getUTCDay() + 6) % 7));
  return segunda.toISOString().slice(0, 7);
}

const proximoMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 1)).toISOString().slice(0, 7);

/** Os dias com produção entre `inicio` e `fim`, cada um com a sua semana, para o relatório. */
export async function lerPeriodoDaProgramacao(inicio: string, fim: string) {
  const mesDe = mesDaSemana(inicio);
  mesDaSemana(fim); // valida a data final
  // Sábado só tem corte, que é da semana da segunda seguinte (pode ser de outro mês).
  const ultimo = new Date(`${fim}T12:00:00Z`);
  if (ultimo.getUTCDay() === 6) ultimo.setUTCDate(ultimo.getUTCDate() + 2);
  const mesAte = mesDaSemana(ultimo.toISOString().slice(0, 10));
  if (inicio > fim) throw Object.assign(new Error('A data inicial é depois da final.'), { status: 400 });
  const br = (data: string) => data.split('-').reverse().join('/');
  const periodo = inicio === fim ? `em ${br(inicio)}` : `de ${br(inicio)} a ${br(fim)}`;
  const mesAtual = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
  if (mesAte < mesAtual) {
    throw Object.assign(new Error('Essas datas são de semanas de meses já encerrados: o relatório sai das semanas do mês atual em diante.'), { status: 400 });
  }
  const meses: string[] = [];
  for (let mes = mesDe < mesAtual ? mesAtual : mesDe; mes <= mesAte; mes = proximoMes(mes)) {
    if (meses.push(mes) > 4) throw Object.assign(new Error('A programação vai até 3 meses à frente.'), { status: 400 });
  }
  const noPeriodo = (data: string) => data >= inicio && data <= fim;
  const itens = (await Promise.all(meses.map(lerProgramacaoDoMes)))
    .flatMap((programacao) => programacao.semanas.flatMap((semana) => semana.dias.map((dia) => ({
      programacao, semana, dia,
      /** Só o corte de sábado está no período; a produção do dia, não. */
      soCorte: !noPeriodo(dia.dia),
    }))))
    .filter(({ dia }) => dia.pedidos.length > 0 && (noPeriodo(dia.dia) || (corteEmDiaSeparado(dia) && noPeriodo(dia.corte))))
    .sort((a, b) => a.dia.dia.localeCompare(b.dia.dia));
  if (!itens.length) {
    throw Object.assign(new Error(`Não há produção programada ${periodo} (fim de semana, feriado, dia vazio ou semana encerrada sem gravar).`), { status: 404 });
  }
  const aviso = mesDe < mesAtual ? 'Dias de semanas de meses já encerrados não entram neste relatório.' : '';
  return { itens, inicio, fim, aviso };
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

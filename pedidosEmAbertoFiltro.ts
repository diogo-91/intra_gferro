// "Pedidos liberados" mostra os mesmos pedidos de "Pedidos em aberto (PCP)": quem define o que está em aberto é o serviço
// nomus-local (o mesmo da tela embutida). Daqui saem as duas regras dele: o número mínimo de pedido (os anteriores não entram)
// e os pedidos encerrados (entregues ou cancelados, baixados lá). Filtra-se por EXCLUSÃO de propósito: pedido novo, que o
// serviço ainda não sincronizou (ele atualiza de hora em hora), não some desta tela.

export interface FiltroEmAberto {
  pedidoMinimo: number;
  encerrados: Set<number>;
}

const VALIDO_POR_MS = 60_000;
const TEMPO_LIMITE_MS = 5_000;
let guardado: { filtro: FiltroEmAberto; em: number } | null = null;
let consulta: Promise<FiltroEmAberto> | null = null;

const enderecoDoServico = () => ({
  base: (process.env.PEDIDOS_PCP_URL || 'http://127.0.0.1:3300').replace(/\/+$/, ''),
  token: (process.env.PEDIDOS_PCP_TOKEN || '').trim(),
});

/**
 * Pede ao serviço de pedidos em aberto que releia o Nomus agora ("Atualizar agora" de lá) e espera terminar. Se já houver uma
 * atualização rodando, espera por ela. Lança erro se o serviço não responder ou avisar que a leitura falhou.
 */
export async function atualizarPedidosEmAberto(): Promise<void> {
  const { base, token } = enderecoDoServico();
  const cabecalhos: Record<string, string> = { 'x-pedidos': '1', ...(token ? { 'x-pedidos-token': token } : {}) };
  const chamar = async (caminho: string, metodo: 'GET' | 'POST' = 'GET') => {
    try {
      return await fetch(`${base}${caminho}`, { method: metodo, headers: cabecalhos, signal: AbortSignal.timeout(TEMPO_LIMITE_MS * 3) });
    } catch {
      throw new Error('O serviço de pedidos em aberto (PCP) não respondeu.');
    }
  };
  const pedido = await chamar('/api/atualizar', 'POST');
  if (pedido.status !== 202 && pedido.status !== 409) throw new Error(`O serviço de pedidos em aberto (PCP) recusou o pedido (${pedido.status}).`);

  let falhas = 0;
  for (const limite = Date.now() + 25 * 60_000; Date.now() < limite; ) {
    await new Promise((ok) => setTimeout(ok, 5_000));
    let estado: any;
    try {
      const resposta = await chamar('/api/atualizacao');
      if (!resposta.ok) throw new Error(`respondeu ${resposta.status}`);
      estado = await resposta.json();
    } catch (erro) {
      if (++falhas >= 6) throw erro;
      continue;
    }
    falhas = 0;
    if (!estado?.rodando) {
      guardado = null; // número mínimo e encerrados são relidos na próxima consulta
      if (estado?.aviso) throw new Error(String(estado.aviso));
      return;
    }
  }
  throw new Error('A atualização dos pedidos em aberto (PCP) está demorando demais; ela continua no serviço.');
}

async function perguntarAoServico(): Promise<FiltroEmAberto> {
  const { base, token } = enderecoDoServico();
  const ler = async (caminho: string) => {
    const resposta = await fetch(`${base}${caminho}`, { headers: token ? { 'x-pedidos-token': token } : {}, signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    if (!resposta.ok) throw new Error(`o serviço de pedidos em aberto respondeu ${resposta.status}`);
    return resposta.json() as Promise<any>;
  };
  const [sincronizacao, encerrados] = await Promise.all([ler('/api/sync'), ler('/api/pedidos?encerrados=so')]);
  const pedidoMinimo = Number(sincronizacao?.pedidoMinimo);
  if (!Number.isFinite(pedidoMinimo) || !Array.isArray(encerrados?.pedidos)) throw new Error('resposta inesperada do serviço de pedidos em aberto');
  return { pedidoMinimo, encerrados: new Set(encerrados.pedidos.map((p: any) => Number(p.numero))) };
}

/** As regras atuais do "em aberto". Se o serviço não responder, vale a última leitura; sem nenhuma, null (a tela mostra tudo e avisa). */
export async function filtroDosPedidosEmAberto(): Promise<FiltroEmAberto | null> {
  if (guardado && Date.now() - guardado.em < VALIDO_POR_MS) return guardado.filtro;
  consulta ??= perguntarAoServico()
    .then((filtro) => { guardado = { filtro, em: Date.now() }; return filtro; })
    .finally(() => { consulta = null; });
  try {
    return await consulta;
  } catch (erro: any) {
    console.error('[pedidos-liberados] não foi possível consultar os pedidos em aberto (PCP):', erro?.message ?? erro);
    return guardado?.filtro ?? null;
  }
}

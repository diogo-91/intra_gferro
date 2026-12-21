import express from 'express';
import path from 'path';
import { mkdir, unlink } from 'fs/promises';
import { randomUUID } from 'crypto';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import PDFDocument from 'pdfkit';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { aquecerRelacaoDePedidos, atualizarDadosVendas, atualizarRankingVendas, atualizarResumosVendas, getRankingVendedores, getPedidosDoVendedor, getResumoVendas, getResumoVendasPorLoja, getPedidosBrutosDaLoja, getComparativoMensalVendas, getGestaoMetasMensais, getResumoFinanceiro, getDreFinanceira, Periodo, IntervaloVendas } from './nomus';
import { lerImpressas, marcarImpressa } from './ordensImpressas';
import { LISTAS_DE_PRODUCAO } from './src/listasDeProducao';
import { ordensDoQuadro } from './src/utils/ordensImpressas';
import { forcarAtualizacaoDoKanban, getKanbanProducao, getRelatorioProducao, getPdfRelatorioProducaoUrl, getPlanejamentoProducao } from './producao';
import { lerPainelEstoque } from './estoque';
import { manterMensagemDeErro } from './erroVisivel';
import { cancelados, ErroCancelados } from './cancelados';
import { ErroFluxoDeCaixa, fluxoDeCaixa } from './fluxoDeCaixa';
import { andamentoDaPergunta, comandarAgente, comandarRolagem, lerAgente, lerRolagem, descartarSemana, estadoDoAssistente, perguntarAoAssistente, gravarRegras, gravarSemana, iniciarAtualizacaoDoNomus, lerAtualizacaoDoNomus, lerPeriodoDaProgramacao, lerProgramacaoDoMes, restaurarRegras, transferirPedido } from './programacaoProducao';
import { gerarPdfProgramacao } from './pdfProgramacao';
import { andamentoPorPedido, comStatusDaFabrica } from './src/utils/andamentoPedidos';
import { gerarPdfRankingVendedores } from './pdfRankingVendedores';
import { gerarPdfResumoVendas } from './pdfResumoVendas';
import { gerarPdfRelatorioFinanceiro } from './pdfRelatorioFinanceiro';
import { gerarPdfRelatorioDetalhado } from './pdfRelatorioDetalhado';
import { gerarPdfPlanejamentoProducao } from './pdfPlanejamentoProducao';
import { COMPOSICAO_MATERIA_PRIMA } from './src/data/composicaoMateriaPrima';
import { salvarReprogramacao, removerReprogramacao, TipoConta } from './reprogramacoes';
import { listarFuncionarios, cadastrarFuncionario, removerFuncionario } from './funcionarios';
import { obterMetasMensais, salvarMetasMensais } from './metasVendas';
import { obterEnqueteAtual, criarEnquete, registrarVoto } from './enquetes';
import * as sac from './sac';
import { obterDadosPlanilhaSac, atualizarDadosPlanilhaSac, iniciarAtualizacaoAutomaticaPlanilhaSac } from './sacPlanilha';
import * as lojasFotos from './lojasFotos';
import { LOJAS, lojaDoVendedor, type LojaId } from './src/data/vendedorLoja';
import { submoduloLojaVendas } from './src/modulos';
import { loginHandler, logoutHandler, meHandler, exigirAutenticacao, exigirAdministrador, exigirPermissaoDeModulo, exigirVisaoDaProgramacao, listarEmailsAdministradores, obterSessao } from './auth';
import { PREFIXO_PEDIDOS_PCP, proxyPedidosPcp } from './pedidosPcpProxy';
import { filtroDosPedidosEmAberto } from './pedidosEmAbertoFiltro';
import { ErroAtualizacaoGeral, estadoDaAtualizacaoGeral, iniciarAtualizacaoGeral } from './atualizacaoGeral';
import { numeroDoCodigoPedido } from './nomus';
import { atualizarPermissoesUsuario, cadastrarUsuario, listarUsuarios, redefinirSenhaUsuario, removerUsuario } from './usuarios';
import { atualizarContaProgramacao, criarContaProgramacao, definirAutorizacaoContaNomus, montarLinhasPeriodo, montarLinhasProgramacao, removerContaProgramacao, validarPeriodo } from './programacaoContas';
import { montarLinhasPedidosLoja, type PedidoLojaLinha, type RespostaPedidosLoja } from './src/pedidosLoja';
import { anexarPrazoGferro } from './prazoGferro';
import { agruparSaidas } from './src/saidasFinanceiras';
import { iniciarAtualizacaoPedidosAbertos, montarRespostaPedidosAbertos } from './pedidosAbertos';
import { iniciarAtualizacaoEntregas, montarRespostaEntregas, validarPeriodoEntregas } from './entregasPainel';
import { montarRespostaMapa, montarRespostaMapaAEntregar, validarPeriodoMapa } from './mapaPedidos';
import { montarRespostaPedidosCombinados } from './pedidosCombinados';
import { ErroPedidosFormato2, montarRespostaPedidosFormato2, salvarLucroTransferido } from './pedidosFormato2';
import { buscarEps } from './epsFinanceiro';
import { ErroCaixa2, marcarTransferencia, transferenciasDe } from './epsCaixa2';
import { lerComissoesLojas, salvarComissoesLojas } from './comissoesLojas';
import { ArquivoInvalido } from './src/comissoesLojas';
import { ErroComissoes, iniciarAtualizacaoComissoes, montarComissoesFabrica, salvarAjuste, salvarTermoAceite, validarMesComissoes } from './comissoesFabrica';
import { buscarAnexoNoPcp, buscarPrintNoPcp, chamarPcp, ErroProblematicos, idPositivo, tipoProblematico } from './problematicos';
import * as chamados from './chamados';
import { criarRotasQualidade } from './qualidadeRotas';
import { enviarMensagemChat, listarMensagensChat, PASTA_ANEXOS_CHAT, type MensagemChatInterno } from './chatInterno';
import { atualizarPedidoGestao, listarPedidosGestao } from './pedidosGestao';
import { gravarOrganograma, lerOrganograma, restaurarOrganograma } from './organograma';
import { gerarPdfOrganograma } from './pdfOrganograma';
import { consultarPedido, criarOrdens, ErroOrdemServico, listarRegistros } from './ordemServico';
import * as credix from './credix';
import { pedidosCancelados } from './credixCancelados';

type SessaoAutenticada = NonNullable<Awaited<ReturnType<typeof obterSessao>>>;

function podeVerVendasGerais(sessao: SessaoAutenticada) {
  return sessao.administrador || sessao.submodulos.includes('vendas:geral');
}

function podeVerGestaoVendas(sessao: SessaoAutenticada) {
  return sessao.administrador || sessao.submodulos.includes('vendas:gestao');
}

function podeVerTodosPedidosVendas(sessao: SessaoAutenticada) {
  return sessao.administrador || sessao.submodulos.includes('vendas:pedidos');
}

function podeVerRankingVendas(sessao: SessaoAutenticada) {
  return sessao.administrador || sessao.submodulos.includes('vendas:ranking');
}

function podeVerLoja(sessao: SessaoAutenticada, lojaId: string): lojaId is LojaId {
  const loja = LOJAS.find((item) => item.id === lojaId);
  return !!loja && (sessao.administrador || sessao.submodulos.includes(submoduloLojaVendas(loja.id)));
}

async function obterSessaoVendas(req: express.Request) {
  const sessao = await obterSessao(req);
  if (!sessao) throw Object.assign(new Error('Não autenticado.'), { status: 401 });
  return sessao;
}

function exigirVendasGerais(sessao: SessaoAutenticada) {
  if (!podeVerVendasGerais(sessao)) {
    throw Object.assign(new Error('Seu acesso ao Dashboard de Vendas está limitado à sua loja.'), { status: 403 });
  }
}

function exigirGestaoVendas(sessao: SessaoAutenticada) {
  if (!podeVerGestaoVendas(sessao)) {
    throw Object.assign(new Error('Você não possui acesso à Gestão de Vendas.'), { status: 403 });
  }
}

function exigirRankingVendas(sessao: SessaoAutenticada) {
  if (!podeVerRankingVendas(sessao)) {
    throw Object.assign(new Error('Você não possui acesso ao Ranking de Vendedores.'), { status: 403 });
  }
}

function filtrarRankingPorSessao<T extends { nome: string }>(sessao: SessaoAutenticada, ranking: T[]): T[] {
  if (podeVerRankingVendas(sessao)) return ranking;
  return ranking.filter((vendedor) => {
    const lojaId = lojaDoVendedor(vendedor.nome);
    return !!lojaId && podeVerLoja(sessao, lojaId);
  });
}

function nomePorEmail(email: string) {
  return email.split('@')[0].split(/[._-]+/).filter(Boolean).map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1)).join(' ');
}

function mensagemChatPublica(mensagem: MensagemChatInterno) {
  return {
    id: mensagem.id,
    senderId: mensagem.senderId,
    senderName: mensagem.senderName,
    content: mensagem.content,
    channelId: mensagem.channelId,
    receiverId: mensagem.receiverId,
    attachments: mensagem.attachments,
    createdAt: mensagem.criadoEm,
    timestamp: new Date(mensagem.criadoEm).toLocaleString('pt-BR'),
  };
}

async function listarContatosChat(sessao: SessaoAutenticada) {
  const usuarios = await listarUsuarios();
  const contatos = new Map(usuarios.filter((usuario) => usuario.modulos.includes('chat')).map((usuario) => [usuario.email, {
    id: usuario.email,
    name: usuario.nome,
    email: usuario.email,
  }]));
  for (const email of listarEmailsAdministradores()) {
    if (!contatos.has(email)) contatos.set(email, { id: email, name: nomePorEmail(email), email });
  }
  contatos.set(sessao.email, {
    id: sessao.email,
    name: sessao.nome || nomePorEmail(sessao.email),
    email: sessao.email,
  });
  return [...contatos.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function validarDataIsoQuery(valor: unknown, nomeParametro: string): string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw Object.assign(new Error(`${nomeParametro} inválido (use o formato AAAA-MM-DD)`), { status: 400 });
  }
  return valor;
}

// "DD/MM/AAAA" (formato de ContaConcluida.dataBaixa, vindo do Nomus) -> "AAAA-MM-DD".
function dataBrParaIso(dataBr: string): string {
  const [dia, mes, ano] = dataBr.split('/');
  return `${ano}-${mes}-${dia}`;
}

const ROTULO_PERIODO: Record<Periodo, string> = {
  dia: 'Hoje',
  semana: 'Esta semana',
  mes: 'Este mês',
};

const NOMES_MES_COMPLETO = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

// Quando um mês específico é selecionado (periodo=mes&mes=AAAA-MM), o rótulo do
// PDF mostra o mês escolhido (ex.: "Julho de 2026") em vez do genérico "Este mês".
function rotuloPeriodo(periodo: Periodo, mes?: string, intervalo?: IntervaloVendas): string {
  if (intervalo) {
    const paraBr = (data: string) => data.split('-').reverse().join('/');
    return intervalo.inicio === intervalo.fim
      ? paraBr(intervalo.inicio)
      : `${paraBr(intervalo.inicio)} a ${paraBr(intervalo.fim)}`;
  }
  if (periodo === 'mes' && mes) {
    const [anoStr, mesStr] = mes.split('-');
    const mesIndex = Number(mesStr) - 1;
    if (mesIndex >= 0 && mesIndex <= 11) {
      return `${NOMES_MES_COMPLETO[mesIndex]} de ${anoStr}`;
    }
  }
  return ROTULO_PERIODO[periodo];
}

// "AAAA-MM" -> "Julho de 2026", pro cabeçalho do relatório financeiro em PDF.
function rotuloMesFinanceiro(mesReferencia: string): string {
  const [anoStr, mesStr] = mesReferencia.split('-');
  const mesIndex = Number(mesStr) - 1;
  return mesIndex >= 0 && mesIndex <= 11 ? `${NOMES_MES_COMPLETO[mesIndex]} de ${anoStr}` : mesReferencia;
}

function validarMesQuery(mes: unknown): string | undefined {
  if (mes === undefined) return undefined;
  if (typeof mes !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    throw Object.assign(new Error('mes inválido (use o formato AAAA-MM)'), { status: 400 });
  }
  return mes;
}

function validarIntervaloVendas(inicio: unknown, fim: unknown): IntervaloVendas | undefined {
  if (inicio === undefined && fim === undefined) return undefined;
  if (typeof inicio !== 'string' || typeof fim !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim)) {
    throw Object.assign(new Error('intervalo inválido (informe início e fim no formato AAAA-MM-DD)'), { status: 400 });
  }
  const dataInicio = new Date(`${inicio}T00:00:00`);
  const dataFim = new Date(`${fim}T00:00:00`);
  if (Number.isNaN(dataInicio.getTime()) || Number.isNaN(dataFim.getTime()) || dataInicio > dataFim) {
    throw Object.assign(new Error('intervalo inválido (a data inicial deve ser anterior ou igual à final)'), { status: 400 });
  }
  return { inicio, fim };
}

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || '',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // API Routes
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'GFERRO Intranet', time: new Date().toISOString() });
  });
  app.use('/api', manterMensagemDeErro);

  // Autenticação — únicas rotas de /api que ficam públicas. Tudo abaixo do
  // middleware exigirAutenticacao passa a exigir o cookie de sessão.
  app.post('/api/auth/login', loginHandler);
  app.post('/api/auth/logout', logoutHandler);
  app.get('/api/auth/me', meHandler);
  // Aviso do Mercado Pago (Credix): rota pública, sem login. A assinatura é conferida e o status é sempre consultado na API deles.
  app.post('/api/webhooks/mercadopago', async (req, res) => {
    try {
      await credix.receberAvisoMp(req.headers, req.body, req.query);
      res.json({ ok: true });
    } catch (error: any) {
      if (!(error instanceof credix.ApiError)) console.error('Erro no aviso do Mercado Pago:', error?.message ?? error);
      res.status(error instanceof credix.ApiError ? error.status : 500).json({ error: error instanceof credix.ApiError ? error.message : 'Erro ao processar o aviso.' });
    }
  });
  app.use('/api', exigirAutenticacao);

  app.get('/api/usuarios', exigirAdministrador, async (_req, res) => {
    res.json(await listarUsuarios());
  });
  app.post('/api/usuarios', exigirAdministrador, async (req, res) => {
    try {
      const { nome, email, senha, modulos, submodulos } = req.body || {};
      if (typeof nome !== 'string' || typeof email !== 'string' || typeof senha !== 'string' || !Array.isArray(modulos) || !Array.isArray(submodulos)) {
        return res.status(400).json({ error: 'Nome, e-mail, senha e módulos são obrigatórios.' });
      }
      res.status(201).json(await cadastrarUsuario({ nome, email, senha, modulos, submodulos }));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível cadastrar o usuário.' });
    }
  });
  app.delete('/api/usuarios/:id', exigirAdministrador, async (req, res) => {
    try {
      await removerUsuario(req.params.id);
      res.status(204).end();
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível remover o usuário.' });
    }
  });
  app.patch('/api/usuarios/:id/permissoes', exigirAdministrador, async (req, res) => {
    try {
      const { modulos, submodulos } = req.body || {};
      if (!Array.isArray(modulos) || !Array.isArray(submodulos)) {
        return res.status(400).json({ error: 'Módulos e submódulos são obrigatórios.' });
      }
      res.json(await atualizarPermissoesUsuario(req.params.id, { modulos, submodulos }));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível atualizar os acessos.' });
    }
  });
  app.patch('/api/usuarios/:id/senha', exigirAdministrador, async (req, res) => {
    try {
      const { senha } = req.body || {};
      if (typeof senha !== 'string') return res.status(400).json({ error: 'Informe a nova senha.' });
      await redefinirSenhaUsuario(req.params.id, senha);
      res.status(204).end();
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível redefinir a senha.' });
    }
  });
  app.use('/api', exigirPermissaoDeModulo);
  app.use('/api/dashboard/programacao', exigirVisaoDaProgramacao);
  // Dashboard > Pedidos > Pedidos em aberto (PCP): tela do projeto nomus-local, repassada já autenticada (ver pedidosPcpProxy.ts).
  app.use(PREFIXO_PEDIDOS_PCP, proxyPedidosPcp);
  app.use('/api/qualidade', criarRotasQualidade());

  const autorChamado = async (req: express.Request) => {
    const sessao = await obterSessao(req);
    if (!sessao) throw Object.assign(new Error('Não autenticado.'), { status: 401 });
    return { sessao, autor: { nome: sessao.nome || sessao.email.split('@')[0], email: sessao.email } };
  };
  const podeAtenderChamado = (sessao: Awaited<ReturnType<typeof obterSessao>>) =>
    !!sessao && (sessao.administrador || sessao.modulos.includes('departamentos'));
  const chamadoPublico = (item: chamados.Chamado, atendente: boolean) => atendente
    ? item
    : { ...item, interacoes: item.interacoes.filter((interacao) => interacao.tipo !== 'nota_interna') };

  app.get('/api/chamados', async (req, res) => {
    try {
      const { sessao } = await autorChamado(req);
      const todos = await chamados.listarChamados();
      const atendimento = req.query.escopo === 'departamento';
      if (atendimento && !podeAtenderChamado(sessao)) return res.status(403).json({ error: 'Sem permissão para atender chamados.' });
      const filtrados = atendimento
        ? todos.filter((item) => !req.query.departamentoId || item.departamentoId === req.query.departamentoId)
        : todos.filter((item) => item.solicitanteEmail === sessao.email);
      res.json(filtrados.map((item) => chamadoPublico(item, atendimento)));
    } catch (error: any) { res.status(error.status || 500).json({ error: error.message || 'Erro ao listar chamados.' }); }
  });
  app.get('/api/chamados/:id', async (req, res) => {
    try {
      const { sessao } = await autorChamado(req);
      const item = (await chamados.listarChamados()).find((chamado) => chamado.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Chamado não encontrado.' });
      const atendente = podeAtenderChamado(sessao);
      if (!atendente && item.solicitanteEmail !== sessao.email) return res.status(403).json({ error: 'Sem acesso a este chamado.' });
      res.json(chamadoPublico(item, atendente));
    } catch (error: any) { res.status(error.status || 500).json({ error: error.message || 'Erro ao consultar chamado.' }); }
  });
  app.post('/api/chamados', async (req, res) => {
    try {
      const { sessao, autor } = await autorChamado(req);
      if (!sessao.administrador && !sessao.modulos.some((m) => m === 'servicos' || m === 'departamentos')) return res.status(403).json({ error: 'Sem permissão para abrir chamados.' });
      res.status(201).json(await chamados.criarChamado(req.body, autor));
    } catch (error: any) { res.status(error.status || 500).json({ error: error.message || 'Erro ao abrir chamado.' }); }
  });
  app.patch('/api/chamados/:id', async (req, res) => {
    try {
      const { sessao, autor } = await autorChamado(req);
      if (!podeAtenderChamado(sessao)) return res.status(403).json({ error: 'Sem permissão para atender chamados.' });
      res.json(await chamados.atualizarChamado(req.params.id, req.body, autor));
    } catch (error: any) { res.status(error.status || 500).json({ error: error.message || 'Erro ao atualizar chamado.' }); }
  });
  app.post('/api/chamados/:id/interacoes', async (req, res) => {
    try {
      const { sessao, autor } = await autorChamado(req);
      const item = (await chamados.listarChamados()).find((chamado) => chamado.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Chamado não encontrado.' });
      const atendente = podeAtenderChamado(sessao);
      if (!atendente && item.solicitanteEmail !== sessao.email) return res.status(403).json({ error: 'Sem acesso a este chamado.' });
      if (req.body?.tipo === 'nota_interna' && !atendente) return res.status(403).json({ error: 'Notas internas são restritas ao atendimento.' });
      res.json(chamadoPublico(await chamados.adicionarInteracao(req.params.id, req.body, autor), atendente));
    } catch (error: any) { res.status(error.status || 500).json({ error: error.message || 'Erro ao registrar interação.' }); }
  });

  // Anexos do SAC — servidos como arquivo estático, mas atrás do mesmo login
  // da intranet (não é rota /api, então o middleware acima não cobre).
  app.use('/uploads/sac', exigirAutenticacao, express.static(sac.PASTA_UPLOADS_SAC));
  // Fotos de fachada das lojas — mesmo esquema.
  app.use('/uploads/lojas', exigirAutenticacao, express.static(lojasFotos.PASTA_UPLOADS_LOJAS));

  const extensoesChatPermitidas = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.zip', '.dwg']);
  const uploadChat = multer({
    storage: multer.diskStorage({
      destination: async (_req, _file, callback) => {
        await mkdir(PASTA_ANEXOS_CHAT, { recursive: true });
        callback(null, PASTA_ANEXOS_CHAT);
      },
      filename: (_req, arquivo, callback) => {
        callback(null, `${randomUUID()}${path.extname(arquivo.originalname).toLowerCase()}`);
      },
    }),
    fileFilter: (_req, arquivo, callback) => {
      if (!extensoesChatPermitidas.has(path.extname(arquivo.originalname).toLowerCase())) {
        return callback(new Error('Formato de anexo não permitido.'));
      }
      callback(null, true);
    },
    limits: { fileSize: 10 * 1024 * 1024 },
  });
  const receberAnexoChat: express.RequestHandler = (req, res, next) => {
    uploadChat.single('anexo')(req, res, (error: any) => {
      if (!error) return next();
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'O anexo deve ter no máximo 10 MB.' });
      }
      return res.status(400).json({ error: error.message || 'Não foi possível receber o anexo.' });
    });
  };

  app.get('/api/chat-interno/estado', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const [contatos, mensagens] = await Promise.all([
        listarContatosChat(sessao),
        listarMensagensChat(sessao.email),
      ]);
      res.json({ contatos, mensagens: mensagens.map(mensagemChatPublica) });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível carregar o chat.' });
    }
  });

  app.get('/api/chat-interno/anexos/:arquivo', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const arquivo = path.basename(req.params.arquivo);
      if (!arquivo || arquivo !== req.params.arquivo) return res.status(400).json({ error: 'Arquivo inválido.' });
      const url = `/api/chat-interno/anexos/${arquivo}`;
      const mensagensVisiveis = await listarMensagensChat(sessao.email);
      const permitido = mensagensVisiveis.some((mensagem) => mensagem.attachments?.some((anexo) => anexo.url === url));
      if (!permitido) return res.status(404).json({ error: 'Anexo não encontrado.' });
      res.sendFile(path.join(PASTA_ANEXOS_CHAT, arquivo));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível baixar o anexo.' });
    }
  });

  app.post('/api/chat-interno/mensagens', receberAnexoChat, async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const contatos = await listarContatosChat(sessao);
      const destinatarios = new Set(contatos.map((contato) => contato.email));
      const attachment = req.file ? {
        name: req.file.originalname,
        url: `/api/chat-interno/anexos/${req.file.filename}`,
        size: req.file.size < 1024 * 1024 ? `${Math.ceil(req.file.size / 1024)} KB` : `${(req.file.size / 1024 / 1024).toFixed(1)} MB`,
        mimeType: req.file.mimetype,
      } : undefined;
      const mensagem = await enviarMensagemChat(
        { ...(req.body || {}), attachment },
        { email: sessao.email, nome: sessao.nome || nomePorEmail(sessao.email) },
        destinatarios
      );
      res.status(201).json(mensagemChatPublica(mensagem));
    } catch (error: any) {
      if (req.file?.path) await unlink(req.file.path).catch(() => undefined);
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível enviar a mensagem.' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const { message, history } = req.body;
      if (!message) {
        return res.status(400).json({ error: 'Mensagem é obrigatória' });
      }

      const systemInstruction = `Você é a IA Assistente Oficial da GFERRO Intranet (GFERRO Siderurgia & Soluções em Aço).
Sua missão é ajudar colaboradores com dúvidas corporativas, normas de segurança (EPIs, NR-12, NR-35, CIPA), procedimentos de RH (férias, holerite, benefícios), chamados de TI, e redação de comunicados internos.

Responda sempre em português do Brasil de forma profissional, objetiva, amigável e clara, utilizando formatação Markdown quando útil (tabelas, tópicos, negrito).

Contexto da GFERRO:
- Nome da Empresa: GFERRO Soluções em Aço
- Setor: Siderurgia, Corte, Dobra, Estruturas Metálicas e Distribuição de Aço
- Valores: Segurança em 1º Lugar, Excelência Operacional, Respeito às Pessoas e Inovação.
- Contatos de Emergência Interna: Segurança do Trabalho (Ramal 190 / Cel (11) 99888-0190), Ambulatório (Ramal 192), TI Chamados (Ramal 4004).`;

      const contents: any[] = [];
      if (history && Array.isArray(history)) {
        for (const h of history) {
          contents.push({
            role: h.role === 'user' ? 'user' : 'model',
            parts: [{ text: h.content }]
          });
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: message }]
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: contents,
        config: {
          systemInstruction,
          temperature: 0.7,
        }
      });

      const reply = response.text || 'Desculpe, não consegui processar sua mensagem no momento.';
      res.json({ reply });
    } catch (error: any) {
      console.error('Erro na API do Gemini Chat:', error);
      res.status(500).json({
        error: 'Erro ao comunicar com a Assistente IA GFERRO.',
        details: error.message
      });
    }
  });

  app.get('/api/vendas/ranking', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resultado = await getRankingVendedores(periodo as Periodo, mes, intervalo);
      res.json({ ...resultado, ranking: filtrarRankingPorSessao(sessao, resultado.ranking) });
    } catch (error: any) {
      console.error('Erro ao buscar ranking de vendedores no Nomus:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  app.get('/api/vendas/resumo', async (req, res) => {
    try {
      exigirVendasGerais(await obterSessaoVendas(req));
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resultado = await getResumoVendas(periodo as Periodo, mes, false, intervalo);
      res.json(resultado);
    } catch (error: any) {
      console.error('Erro ao buscar resumo de vendas no Nomus:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  app.get('/api/vendas/comparativo-mensal', async (req, res) => {
    try {
      exigirVendasGerais(await obterSessaoVendas(req));
      const mes = validarMesQuery(req.query.mes);
      res.json(await getComparativoMensalVendas(mes));
    } catch (error: any) {
      console.error('Erro ao buscar comparativo mensal de vendas:', error);
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Erro ao buscar comparativo mensal de vendas',
        details: error.message,
      });
    }
  });

  app.get('/api/vendas/gestao-metas', async (req, res) => {
    try {
      exigirGestaoVendas(await obterSessaoVendas(req));
      const mes = validarMesQuery(req.query.mes);
      if (!mes) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
      res.json(await getGestaoMetasMensais(mes));
    } catch (error: any) {
      console.error('Erro ao buscar metas mensais de gestão:', error);
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Erro ao buscar metas mensais de gestão',
        details: error.message,
      });
    }
  });

  app.put('/api/vendas/gestao-metas', exigirAdministrador, async (req, res) => {
    try {
      const mes = validarMesQuery(req.body?.mes);
      if (!mes) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
      const metas = salvarMetasMensais(mes, req.body?.metas || {});
      res.json({ mes, metas, salvoEm: new Date().toISOString() });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Não foi possível salvar as metas mensais.' });
    }
  });

  app.get('/api/vendas/vendedores/pedidos', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const nome = typeof req.query.nome === 'string' ? req.query.nome.trim() : '';
      if (!nome) return res.status(400).json({ error: 'Informe o vendedor.' });
      const lojaId = lojaDoVendedor(nome);
      if (!podeVerVendasGerais(sessao) && (!lojaId || !podeVerLoja(sessao, lojaId))) {
        return res.status(403).json({ error: 'Você não possui acesso aos pedidos deste vendedor.' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      res.json(await getPedidosDoVendedor(periodo as Periodo, nome, mes, intervalo));
    } catch (error: any) {
      console.error('Erro ao buscar pedidos do vendedor no Nomus:', error);
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Erro ao buscar pedidos do vendedor',
        details: error.message,
      });
    }
  });

  app.post('/api/vendas/atualizar', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resultado = await atualizarDadosVendas(periodo as Periodo, mes, intervalo);
      if (podeVerVendasGerais(sessao)) {
        return res.json({ ...resultado, ranking: filtrarRankingPorSessao(sessao, resultado.ranking) });
      }
      const resumosLojas = Object.fromEntries(
        Object.entries(resultado.resumosLojas).filter(([lojaId]) => podeVerLoja(sessao, lojaId))
      );
      res.json({
        ranking: filtrarRankingPorSessao(sessao, resultado.ranking),
        atualizadoEm: resultado.atualizadoEm,
        resumosLojas,
      });
    } catch (error: any) {
      console.error('Erro ao forçar atualização das vendas no Nomus:', error);
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Erro ao atualizar os dados de vendas',
        details: error.message,
      });
    }
  });

  app.post('/api/vendas/ranking/atualizar', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      exigirRankingVendas(sessao);
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resultado = await atualizarRankingVendas(periodo as Periodo, mes, intervalo);
      res.json({ ...resultado, ranking: filtrarRankingPorSessao(sessao, resultado.ranking) });
    } catch (error: any) {
      console.error('Erro ao atualizar ranking de vendedores no Nomus:', error);
      res.status(error.status || 500).json({
        error: error.status ? error.message : 'Erro ao atualizar o ranking de vendedores',
        details: error.message,
      });
    }
  });

  app.get('/api/vendas/lojas/:lojaId/resumo', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const { lojaId } = req.params;
      if (!LOJAS.some((l) => l.id === lojaId)) {
        return res.status(400).json({ error: 'Loja desconhecida.' });
      }
      if (!podeVerLoja(sessao, lojaId)) {
        return res.status(403).json({ error: 'Você não possui acesso a esta loja.' });
      }
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resultado = await getResumoVendasPorLoja(periodo as Periodo, lojaId, mes, intervalo);
      // Meta do mês da tela como definida em Gestão > Metas mensais (mês sem meta salva repete o último salvo).
      const mesDaMeta = mes ?? intervalo?.inicio.slice(0, 7) ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
      res.json({ ...resultado, metaVendas: obterMetasMensais(mesDaMeta)[lojaId] });
    } catch (error: any) {
      console.error('Erro ao buscar resumo de vendas por loja no Nomus:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  // Status de produção e logística das linhas da loja. Vai junto da própria relação, então quem só tem Vendas vê
  // apenas o status dos pedidos que já pode ver. Se o Apontamento não responder, a relação sai sem o status.
  const comStatusDeProducao = async (linhas: PedidoLojaLinha[]) => {
    try {
      return { statusFabrica: true, pedidos: comStatusDaFabrica(linhas, andamentoPorPedido(await getKanbanProducao(true))) };
    } catch (error: any) {
      console.error('Status de produção indisponível para os pedidos da loja:', error?.message ?? error);
      return { statusFabrica: false, pedidos: linhas };
    }
  };

  // Relação de pedidos da loja com a situação de prazo (atrasado, vence em breve...).
  app.get('/api/vendas/lojas/:lojaId/pedidos', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const { lojaId } = req.params;
      if (!LOJAS.some((l) => l.id === lojaId)) {
        return res.status(400).json({ error: 'Loja desconhecida.' });
      }
      if (!podeVerLoja(sessao, lojaId)) {
        return res.status(403).json({ error: 'Você não possui acesso a esta loja.' });
      }
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const { pedidos, atualizadoEm, fechamentoOficial, carregando } = await getPedidosBrutosDaLoja(periodo as Periodo, lojaId, mes, intervalo);
      const resposta: RespostaPedidosLoja = {
        lojaId,
        atualizadoEm,
        ...(fechamentoOficial ? { fechamentoOficial } : {}),
        ...(carregando ? { carregando } : {}),
        ...await comStatusDeProducao(await anexarPrazoGferro(montarLinhasPedidosLoja(pedidos))),
      };
      res.json(resposta);
    } catch (error: any) {
      console.error('Erro ao buscar pedidos da loja no Nomus:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  // Relação de pedidos de todas as lojas (com a loja de cada um) — exige a permissão "Todos os pedidos".
  app.get('/api/vendas/pedidos', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      if (!podeVerTodosPedidosVendas(sessao)) {
        return res.status(403).json({ error: 'Você não possui acesso à relação de todos os pedidos.' });
      }
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const { pedidos, atualizadoEm, fechamentoOficial, carregando } = await getPedidosBrutosDaLoja(periodo as Periodo, null, mes, intervalo);
      const nomesDasLojas = new Map<string, string>(LOJAS.map((l) => [l.id, l.nome]));
      const resposta: RespostaPedidosLoja = {
        lojaId: 'todas',
        atualizadoEm,
        ...(fechamentoOficial ? { fechamentoOficial } : {}),
        ...(carregando ? { carregando } : {}),
        ...await comStatusDeProducao(await anexarPrazoGferro(montarLinhasPedidosLoja(pedidos.map((p) => ({ ...p, loja: (p.loja && nomesDasLojas.get(p.loja)) || 'Sem loja' }))))),
      };
      res.json(resposta);
    } catch (error: any) {
      console.error('Erro ao buscar todos os pedidos no Nomus:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  app.get('/api/vendas/ranking/pdf', async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      exigirRankingVendas(sessao);
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const { ranking, atualizadoEm } = await getRankingVendedores(periodo as Periodo, mes, intervalo);
      const rankingPermitido = filtrarRankingPorSessao(sessao, ranking);

      const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="ranking-vendedores-${mes || periodo}.pdf"`);
      doc.pipe(res);
      gerarPdfRankingVendedores(doc, {
        periodoRotulo: rotuloPeriodo(periodo as Periodo, mes, intervalo),
        // Mesma regra da tela: o ranking geral representa a empresa inteira,
        // inclusive vendedores ainda sem unidade cadastrada.
        ranking: rankingPermitido,
        atualizadoEm: new Date(atualizadoEm).toLocaleString('pt-BR'),
      });
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar PDF do ranking de vendedores:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao gerar PDF', details: error.message });
    }
  });

  const IDS_LOJAS_VALIDOS = new Set<string>(LOJAS.map((l) => l.id));

  const uploadLojaFoto = multer({
    storage: multer.diskStorage({
      destination: async (_req, _file, cb) => {
        await mkdir(lojasFotos.PASTA_UPLOADS_LOJAS, { recursive: true });
        cb(null, lojasFotos.PASTA_UPLOADS_LOJAS);
      },
      filename: (_req, file, cb) => {
        cb(null, `${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`);
      },
    }),
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.startsWith('image/')) {
        return cb(new Error('Envie um arquivo de imagem.'));
      }
      cb(null, true);
    },
    limits: { fileSize: 8 * 1024 * 1024 },
  });

  app.get('/api/vendas/lojas/fotos', async (_req, res) => {
    res.json(await lojasFotos.listarFotosLojas());
  });

  app.post('/api/vendas/lojas/:lojaId/foto', uploadLojaFoto.single('foto'), async (req, res) => {
    try {
      const sessao = await obterSessaoVendas(req);
      const { lojaId } = req.params;
      if (!IDS_LOJAS_VALIDOS.has(lojaId)) {
        return res.status(400).json({ error: 'Loja desconhecida.' });
      }
      if (!podeVerLoja(sessao, lojaId)) {
        return res.status(403).json({ error: 'Você não possui acesso a esta loja.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Nenhuma imagem enviada.' });
      }
      const url = `/uploads/lojas/${req.file.filename}`;
      await lojasFotos.definirFotoLoja(lojaId, url);
      res.json({ url });
    } catch (error: any) {
      console.error('Erro ao salvar foto da loja:', error);
      res.status(500).json({ error: 'Erro ao salvar a foto', details: error.message });
    }
  });

  app.get('/api/vendas/resumo/pdf', async (req, res) => {
    try {
      exigirVendasGerais(await obterSessaoVendas(req));
      const periodo = (req.query.periodo as string) || 'mes';
      if (!['dia', 'semana', 'mes'].includes(periodo)) {
        return res.status(400).json({ error: 'periodo inválido (use dia, semana ou mes)' });
      }
      const mes = validarMesQuery(req.query.mes);
      const intervalo = validarIntervaloVendas(req.query.inicio, req.query.fim);
      const resumo = await getResumoVendas(periodo as Periodo, mes, false, intervalo);

      const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="painel-vendas-${mes || periodo}.pdf"`);
      doc.pipe(res);
      gerarPdfResumoVendas(doc, {
        periodoRotulo: rotuloPeriodo(periodo as Periodo, mes, intervalo),
        resumo,
        atualizadoEm: new Date(resumo.atualizadoEm).toLocaleString('pt-BR'),
      });
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar PDF do resumo de vendas:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao gerar PDF', details: error.message });
    }
  });

  app.get('/api/financeiro/resumo', async (req, res) => {
    try {
      const mes = req.query.mes as string | undefined;
      if (mes && !/^\d{4}-\d{2}$/.test(mes)) {
        return res.status(400).json({ error: 'mes inválido (use o formato AAAA-MM)' });
      }
      const resumo = await getResumoFinanceiro(mes);
      res.json(resumo);
    } catch (error: any) {
      console.error('Erro ao buscar resumo financeiro no Nomus:', error);
      res.status(500).json({ error: 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  app.get('/api/financeiro/dre', async (req, res) => {
    try {
      const mes = req.query.mes as string | undefined;
      if (mes && !/^\d{4}-\d{2}$/.test(mes)) {
        return res.status(400).json({ error: 'mes inválido (use o formato AAAA-MM)' });
      }
      res.json(await getDreFinanceira(mes));
    } catch (error: any) {
      console.error('Erro ao montar DRE no Nomus:', error);
      res.status(500).json({ error: 'Erro ao buscar dados da DRE no Nomus', details: error.message });
    }
  });

  // Saídas do caixa por título da DRE: pagamentos feitos no período (De/Até, até 6 meses), do mesmo resumo
  // em cache do painel Financeiro.
  app.get('/api/financeiro/saidas', async (req, res) => {
    try {
      const periodo = validarPeriodo(req.query.inicio, req.query.fim);
      const resumos = [];
      for (const mes of periodo.meses) resumos.push(await getResumoFinanceiro(mes));
      const pagamentos = resumos.flatMap((resumo) => resumo.contasConcluidas);
      const atualizadoEm = resumos.map((resumo) => resumo.atualizadoEm).sort()[0];
      res.json(agruparSaidas(pagamentos, periodo.inicio, periodo.fim, atualizadoEm));
    } catch (error: any) {
      console.error('Erro ao montar as saídas do financeiro:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Nomus', details: error.message });
    }
  });

  // Dashboard > Pedidos: pedidos em aberto no Nomus, com loja, atraso e o que ainda há a receber. Responde na hora
  // com o último estado guardado (a leitura do Nomus roda em segundo plano).
  // "Atualizar tudo" (botão do topo): força a releitura de todas as áreas em segundo plano e informa o andamento.
  app.get('/api/atualizacao-geral', (_req, res) => {
    res.json(estadoDaAtualizacaoGeral());
  });
  app.post('/api/atualizacao-geral', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      res.status(202).json(iniciarAtualizacaoGeral((sessao?.nome || sessao?.email || 'Intranet').trim()));
    } catch (error: any) {
      const conhecido = error instanceof ErroAtualizacaoGeral;
      if (!conhecido) console.error('Erro ao iniciar a atualização geral:', error);
      res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : 'Não foi possível iniciar a atualização geral.' });
    }
  });

  app.get('/api/dashboard/pedidos', async (req, res) => {
    try {
      // Os mesmos pedidos de "Pedidos em aberto (PCP)": fora os anteriores ao número mínimo e os encerrados lá.
      const [resposta, filtro] = await Promise.all([montarRespostaPedidosAbertos(req.query.atualizar === '1'), filtroDosPedidosEmAberto()]);
      if (!filtro) return res.json({ ...resposta, emAbertoPcp: { aplicado: false } });
      let ocultosAntigos = 0;
      let ocultosEncerrados = 0;
      const pedidos = resposta.pedidos.filter((pedido) => {
        const numero = numeroDoCodigoPedido(pedido.codigo);
        if (numero === null) return true;
        if (numero < filtro.pedidoMinimo) { ocultosAntigos++; return false; }
        if (filtro.encerrados.has(numero)) { ocultosEncerrados++; return false; }
        return true;
      });
      res.json({ ...resposta, pedidos, emAbertoPcp: { aplicado: true, pedidoMinimo: filtro.pedidoMinimo, ocultosAntigos, ocultosEncerrados } });
    } catch (error: any) {
      console.error('Erro ao montar o dashboard de pedidos:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar os pedidos em aberto.', details: error.message });
    }
  });

  // Dashboard > Pedidos > Pedidos Formato 2: pedidos liberados classificados pela regra de prazo (contrato, % pago).
  app.get('/api/dashboard/pedidos-formato2', async (_req, res) => {
    try {
      res.json(await montarRespostaPedidosFormato2());
    } catch (error: any) {
      console.error('Erro ao montar os pedidos formato 2:', error);
      res.status(500).json({ error: 'Erro ao buscar os pedidos formato 2.' });
    }
  });
  // Confirmação (feita à mão) de que o lucro de um pedido foi transferido.
  app.put('/api/dashboard/pedidos-formato2/lucro', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      const usuario = (sessao?.nome || sessao?.email || 'Intranet').trim();
      res.json({ ok: true, lucroTransferido: await salvarLucroTransferido(req.body?.codigo, req.body?.transferido, usuario) });
    } catch (error: any) {
      const conhecido = error instanceof ErroPedidosFormato2;
      if (!conhecido) console.error('Erro ao salvar a transferência do lucro:', error);
      res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : 'Não foi possível salvar a transferência do lucro.' });
    }
  });

  // Dashboard > Pedidos > Pedidos combinados: pedidos liberados cuja observação no Nomus cita o Dirceu. Responde na hora com o
  // último estado guardado (a leitura do Nomus roda em segundo plano).
  app.get('/api/dashboard/pedidos-combinados', async (_req, res) => {
    try {
      res.json(await montarRespostaPedidosCombinados());
    } catch (error: any) {
      console.error('Erro ao montar os pedidos combinados:', error);
      res.status(500).json({ error: 'Erro ao buscar os pedidos combinados.' });
    }
  });

  // Dashboard > Entregas: entregas lançadas no apontamento de produção, ligadas ao pedido do Nomus (vendedor, loja,
  // valor, recebimento na entrega e prazo). Responde na hora com o último estado guardado.
  // Dashboard > Estoque: almoxarifado do app de Apontamento (só leitura; ver estoque.ts).
  // Dashboard > Programação: proposta do agente de PCP calculada pelo serviço nomus-local (só leitura; ver programacaoProducao.ts).
  app.get('/api/dashboard/programacao', async (req, res) => {
    try {
      res.json(await lerProgramacaoDoMes(String(req.query.mes ?? '')));
    } catch (error: any) {
      console.error('Erro ao ler a programação de produção:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível calcular a programação de produção.' });
    }
  });

  // Botão "Atualizar": manda o serviço buscar tudo de novo no Nomus e deixa a tela acompanhar o andamento.
  app.post('/api/dashboard/programacao/atualizar-nomus', async (req, res) => {
    try {
      if (!(await obterSessao(req))) return res.status(401).json({ error: 'Não autenticado.' });
      // O status das linhas vem do Apontamento, que também lê o Nomus: manda ele atualizar junto (se falhar, a programação segue).
      const apontamento = forcarAtualizacaoDoKanban().then(() => true, (erro) => { console.error('Erro ao pedir a atualização ao Apontamento:', erro?.message ?? erro); return false; });
      await iniciarAtualizacaoDoNomus();
      res.status(202).json({ ok: true, apontamento: await apontamento });
    } catch (error: any) {
      console.error('Erro ao pedir a atualização do Nomus:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível pedir a atualização.' });
    }
  });
  app.get('/api/dashboard/programacao/atualizacao', async (_req, res) => {
    try {
      res.json(await lerAtualizacaoDoNomus());
    } catch (error: any) {
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível ler o andamento da atualização.' });
    }
  });

  // Organograma da fábrica: quem está em cada departamento (o que o gestor arrasta fica gravado).
  app.get('/api/dashboard/organograma', async (_req, res) => {
    try {
      res.json(await lerOrganograma());
    } catch (error: any) {
      console.error('Erro ao ler o organograma:', error?.message ?? error);
      res.status(500).json({ error: 'Não foi possível carregar o organograma.' });
    }
  });
  app.get('/api/dashboard/organograma/pdf', async (_req, res) => {
    try {
      const doc = new PDFDocument({ margin: 32, size: 'A4', layout: 'landscape' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="organograma-gferro.pdf"');
      doc.pipe(res);
      gerarPdfOrganograma(doc, await lerOrganograma());
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar o PDF do organograma:', error?.message ?? error);
      if (!res.headersSent) res.status(500).json({ error: 'Não foi possível gerar o PDF.' });
    }
  });
  app.put('/api/dashboard/organograma', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      res.json(await gravarOrganograma(req.body?.movimentos, (sessao.nome || sessao.email).trim()));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Não foi possível salvar o organograma.' });
    }
  });
  app.delete('/api/dashboard/organograma', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      res.json(await restaurarOrganograma((sessao.nome || sessao.email).trim()));
    } catch (error: any) {
      res.status(500).json({ error: 'Não foi possível restaurar o organograma.' });
    }
  });

  // Relatório completo (PDF) do período escolhido.
  app.get('/api/dashboard/programacao/relatorio/pdf', async (req, res) => {
    try {
      const dados = await lerPeriodoDaProgramacao(String(req.query.inicio ?? ''), String(req.query.fim ?? ''));
      const doc = new PDFDocument({ margin: 32, size: 'A4', layout: 'landscape', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      const nome = dados.inicio === dados.fim ? dados.inicio : `${dados.inicio}-a-${dados.fim}`;
      res.setHeader('Content-Disposition', `attachment; filename="programacao-${nome}.pdf"`);
      doc.pipe(res);
      gerarPdfProgramacao(doc, dados);
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar o relatório da programação:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível gerar o relatório.' });
    }
  });

  // Programação PCP > Assistente: o Grok consulta e simula a programação (não grava nada; ver o serviço nomus-local).
  const doAssistente = (acao: (req: express.Request) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
    try {
      res.json(await acao(req));
    } catch (error: any) {
      console.error('Erro no assistente da programação:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível falar com o assistente.' });
    }
  };
  app.get('/api/dashboard/programacao/assistente', doAssistente(() => estadoDoAssistente()));
  app.post('/api/dashboard/programacao/assistente', doAssistente((req) => perguntarAoAssistente(req.body?.mensagens)));
  app.get('/api/dashboard/programacao/assistente/:id', doAssistente(async (req) => andamentoDaPergunta(String(req.params.id))));

  // Programação PCP > Agente IA: situação e histórico do agente autônomo; quem liga, desliga ou roda fica registrado.
  app.get('/api/dashboard/programacao/agente', doAssistente(() => lerAgente()));
  app.post('/api/dashboard/programacao/agente', doAssistente(async (req) => {
    const sessao = await obterSessao(req);
    if (!sessao) throw Object.assign(new Error('Não autenticado.'), { status: 401 });
    return comandarAgente(req.body?.acao, sessao.nome || nomePorEmail(sessao.email));
  }));

  // Programação PCP > Agente IA: rolagem automática (o que não entrou em produção no dia vai para o próximo dia aberto).
  app.get('/api/dashboard/programacao/rolagem', doAssistente(() => lerRolagem()));
  app.post('/api/dashboard/programacao/rolagem', doAssistente(async (req) => {
    const sessao = await obterSessao(req);
    if (!sessao) throw Object.assign(new Error('Não autenticado.'), { status: 401 });
    return comandarRolagem(req.body?.acao, sessao.nome || nomePorEmail(sessao.email));
  }));

  // Edições da programação (semana gravada e regras): exigem o mesmo módulo; quem alterou fica registrado.
  const editarProgramacao = (acao: (req: express.Request, quem: string) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      await acao(req, sessao.nome || nomePorEmail(sessao.email));
      res.json({ ok: true });
    } catch (error: any) {
      console.error('Erro ao gravar a programação de produção:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível gravar a programação.' });
    }
  };
  // Programação PCP > Ordens impressas: as ordens do quadro do Apontamento e quem marcou cada uma como impressa.
  app.get('/api/dashboard/programacao/ordens-impressas', async (_req, res) => {
    try {
      // Sem o registro das ordens criadas a lista ainda sai, só com menos detalhe nelas.
      const [quadro, impressas, criadas] = await Promise.all([getKanbanProducao(true), lerImpressas(), listarRegistros().catch(() => [])]);
      res.json({ ordens: ordensDoQuadro(quadro, impressas, criadas), atualizadoEm: quadro.atualizadoEm });
    } catch (error: any) {
      console.error('Erro ao ler as ordens impressas:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível ler as ordens no Apontamento.' });
    }
  });
  app.put('/api/dashboard/programacao/ordens-impressas/:idOrdem', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      res.json({ impressa: await marcarImpressa(req.params.idOrdem, req.body?.impressa, sessao.nome || nomePorEmail(sessao.email)) });
    } catch (error: any) {
      console.error('Erro ao marcar ordem impressa:', error?.message ?? error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Não foi possível gravar.' });
    }
  });
  // Os cancelados (Nomus e PCP) entre os pedidos das listas de produção.
  app.get('/api/dashboard/programacao/listas/cancelados', async (_req, res) => {
    try {
      res.json({ cancelados: await pedidosCancelados(LISTAS_DE_PRODUCAO.flatMap((l) => l.numeros)) });
    } catch (error: any) {
      console.error('Erro ao conferir os cancelados das listas:', error?.message ?? error);
      res.status(502).json({ error: 'Não foi possível conferir os cancelados no Nomus.' });
    }
  });
  app.put('/api/dashboard/programacao/semana', editarProgramacao((req, quem) => gravarSemana(req.body?.inicio, req.body?.dias, quem)));
  app.delete('/api/dashboard/programacao/semana/:inicio', editarProgramacao((req) => descartarSemana(String(req.params.inicio))));
  app.post('/api/dashboard/programacao/transferir', editarProgramacao((req, quem) => transferirPedido(req.body?.numero, req.body?.de, req.body?.para, quem)));
  app.put('/api/dashboard/programacao/regras', editarProgramacao((req, quem) => gravarRegras(req.body?.regras, quem)));
  app.delete('/api/dashboard/programacao/regras', editarProgramacao(() => restaurarRegras()));

  // Dashboard > Ordem de Serviço: busca o pedido, cria a ordem no Nomus e guarda o registro (ver ordemServico.ts).
  const rotaDeOrdem = (acao: (req: express.Request) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
    try {
      res.json(await acao(req));
    } catch (error: any) {
      console.error('Erro na ordem de serviço:', error?.message ?? error);
      const conhecido = error instanceof ErroOrdemServico;
      res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : 'Não foi possível concluir. Veja o registro antes de tentar de novo.' });
    }
  };
  app.get('/api/dashboard/ordem-servico/pedido/:numero', rotaDeOrdem((req) => consultarPedido(req.params.numero)));
  app.get('/api/dashboard/ordem-servico/registros', rotaDeOrdem(async () => ({ registros: await listarRegistros() })));
  app.post('/api/dashboard/ordem-servico', rotaDeOrdem(async (req) => {
    const sessao = await obterSessao(req);
    if (!sessao) throw new ErroOrdemServico('Não autenticado.', 401);
    return { registros: await criarOrdens(req.body, { nome: sessao.nome || nomePorEmail(sessao.email), email: sessao.email }) };
  }));

  // Dashboard > Credix: carteiras, clientes, pedidos, loja (PIX) e configurações (ver credix.ts).
  const rotaCredix = (acao: (req: express.Request, usuario: credix.Usuario) => Promise<unknown>, sucesso = 200) => async (req: express.Request, res: express.Response) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) throw new credix.ApiError(401, 'Não autenticado.');
      res.status(sucesso).json(await acao(req, { email: sessao.email, nome: sessao.nome || nomePorEmail(sessao.email) }));
    } catch (error: any) {
      const conhecido = error instanceof credix.ApiError;
      if (!conhecido) console.error('Erro no Credix:', error?.message ?? error);
      res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : 'Não foi possível concluir a operação.' });
    }
  };
  const idDe = (req: express.Request) => Number(req.params.id);
  const C = '/api/dashboard/credix';
  // Status de produção por pedido (as bolinhas Corte/Forro/Pintura/Colagem/Exp./Log.), pelo quadro do Apontamento.
  // Se o Apontamento não responder, a carteira continua abrindo, só sem as bolinhas.
  app.get(`${C}/producao`, rotaCredix(async () => {
    try { return { disponivel: true, pedidos: andamentoPorPedido(await getKanbanProducao(true)) }; }
    catch (error: any) { console.error('Credix: Apontamento indisponível:', error?.message ?? error); return { disponivel: false, pedidos: {} }; }
  }));
  // Pedidos já cancelados (Nomus ou Programação do PCP): a carteira mostra "cancelado" e não soma o valor. ?numeros=2153,2081
  app.get(`${C}/cancelados`, rotaCredix(async (req) => ({ cancelados: await pedidosCancelados(String(req.query.numeros ?? '').split(',').map(Number)) })));
  app.get(`${C}/clients`, rotaCredix(() => credix.listarClientes()));
  app.post(`${C}/clients/find-or-create`, rotaCredix((req) => credix.acharOuCriarCliente(req.body)));
  app.post(`${C}/clients`, rotaCredix((req) => credix.criarCliente(req.body), 201));
  app.put(`${C}/clients/:id`, rotaCredix((req) => credix.alterarCliente(idDe(req), req.body)));
  app.delete(`${C}/clients/:id`, rotaCredix((req) => credix.excluirCliente(idDe(req))));
  app.get(`${C}/orders`, rotaCredix(() => credix.listarPedidos()));
  app.post(`${C}/orders`, rotaCredix((req) => credix.criarPedidos(req.body), 201));
  app.put(`${C}/orders/:id`, rotaCredix((req) => credix.alterarPedido(idDe(req), req.body)));
  app.delete(`${C}/orders/:id`, rotaCredix((req) => credix.excluirPedido(idDe(req))));
  app.get(`${C}/wallets`, rotaCredix(() => credix.listarCarteiras()));
  app.post(`${C}/wallets`, rotaCredix((req) => credix.criarCarteira(req.body), 201));
  app.put(`${C}/wallets/:id`, rotaCredix((req) => credix.renomearCarteira(idDe(req), req.body)));
  app.delete(`${C}/wallets/:id`, rotaCredix((req) => credix.excluirCarteira(idDe(req))));
  app.post(`${C}/wallets/:id/assign`, rotaCredix((req) => credix.moverParaCarteira(idDe(req), req.body)));
  app.get(`${C}/cart`, rotaCredix(() => credix.verCarrinho()));
  app.post(`${C}/cart`, rotaCredix((req) => credix.adicionarAoCarrinho(req.body)));
  app.delete(`${C}/cart`, rotaCredix(() => credix.esvaziarCarrinho()));
  app.delete(`${C}/cart/:id`, rotaCredix((req) => credix.tirarDoCarrinho(idDe(req))));
  app.post(`${C}/checkout`, rotaCredix((_req, usuario) => credix.finalizarCompra(usuario), 201));
  app.get(`${C}/store/config`, rotaCredix(async () => credix.configuracaoDaLoja()));
  app.get(`${C}/payments`, rotaCredix((_req, usuario) => credix.listarPagamentos(usuario)));
  app.get(`${C}/payments/:id`, rotaCredix((req, usuario) => credix.verPagamento(idDe(req), usuario)));
  app.post(`${C}/payments/:id/cancel`, rotaCredix((req, usuario) => credix.cancelarPagamento(idDe(req), usuario)));
  app.post(`${C}/payments/:id/simulate`, rotaCredix((req, usuario) => credix.simularPagamento(idDe(req), req.body?.result, usuario)));
  app.get(`${C}/settings`, rotaCredix((_req, usuario) => credix.lerConfiguracao(usuario)));
  app.put(`${C}/settings`, rotaCredix((req, usuario) => credix.gravarConfiguracao(req.body, usuario)));
  app.delete(`${C}/settings`, rotaCredix((_req, usuario) => credix.restaurarConfiguracao(usuario)));

  app.get('/api/dashboard/estoque', async (req, res) => {
    try {
      const dias = req.query.dias === '30' ? 30 : 7;
      res.json(await lerPainelEstoque(dias, req.query.atualizar === '1'));
    } catch (error: any) {
      console.error('Erro ao ler o estoque do Apontamento:', error?.message ?? error);
      res.status(error.status || 502).json({ error: error.status ? error.message : 'Não foi possível ler o almoxarifado do app de Apontamento.' });
    }
  });

  app.get('/api/dashboard/entregas', async (req, res) => {
    try {
      const { inicio, fim } = validarPeriodoEntregas(req.query.inicio, req.query.fim);
      res.json(await montarRespostaEntregas(inicio, fim, req.query.atualizar === '1'));
    } catch (error: any) {
      console.error('Erro ao montar o dashboard de entregas:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar as entregas.', details: error.message });
    }
  });

  // Dashboard > Pedidos > Pedidos problemáticos: urgentes, devoluções e clientes/defeitos. Os registros ficam no PCP; aqui só
  // se repassa a consulta/gravação, em nome do usuário logado.
  const repassarParaPcp = (executar: (req: express.Request, usuario: string) => Promise<unknown>, mensagemPadrao: string): express.RequestHandler => async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      const usuario = (sessao?.nome || sessao?.email || 'Intranet').trim();
      res.json(await executar(req, usuario));
    } catch (error: any) {
      if (!(error instanceof ErroProblematicos)) console.error('Erro nos pedidos problemáticos:', error);
      res.status(error instanceof ErroProblematicos ? error.status : 500).json({ error: error instanceof ErroProblematicos ? error.message : mensagemPadrao });
    }
  };
  app.get('/api/problematicos', repassarParaPcp((_req, usuario) => chamarPcp('GET', '/api/problematicos', usuario), 'Erro ao buscar os pedidos problemáticos.'));
  app.get('/api/problematicos/pedidos', repassarParaPcp((req, usuario) => chamarPcp('GET', `/api/problematicos/pedidos?q=${encodeURIComponent(String(req.query.q ?? '').slice(0, 80))}`, usuario), 'Erro ao buscar o pedido.'));
  app.get('/api/problematicos/pedidos/:numero', repassarParaPcp((req, usuario) => chamarPcp('GET', `/api/problematicos/pedidos/${idPositivo(req.params.numero)}`, usuario), 'Erro ao buscar os dados do pedido.'));
  // Devoluções > Ações (etapas do atendimento e prints). Ficam antes das rotas genéricas por tabela.
  app.get('/api/problematicos/devolucoes/:id/acoes', repassarParaPcp((req, usuario) => chamarPcp('GET', `/api/problematicos/devolucoes/${idPositivo(req.params.id)}/acoes`, usuario), 'Erro ao buscar as ações da devolução.'));
  app.put('/api/problematicos/devolucoes/:id/acoes', repassarParaPcp((req, usuario) => chamarPcp('PUT', `/api/problematicos/devolucoes/${idPositivo(req.params.id)}/acoes`, usuario, req.body || {}), 'Erro ao salvar as ações da devolução.'));
  app.post('/api/problematicos/devolucoes/:id/acoes/prints', repassarParaPcp((req, usuario) => chamarPcp('POST', `/api/problematicos/devolucoes/${idPositivo(req.params.id)}/acoes/prints`, usuario, req.body || {}), 'Erro ao anexar o print.'));
  app.get('/api/problematicos/prints/:id', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      const print = await buscarPrintNoPcp(idPositivo(req.params.id), (sessao?.nome || sessao?.email || 'Intranet').trim());
      res.set({ 'Content-Type': print.tipo, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=3600' }).send(print.dados);
    } catch (error: any) {
      if (!(error instanceof ErroProblematicos)) console.error('Erro ao buscar o print:', error);
      res.status(error instanceof ErroProblematicos ? error.status : 500).json({ error: error instanceof ErroProblematicos ? error.message : 'Erro ao buscar o print.' });
    }
  });
  app.delete('/api/problematicos/prints/:id', repassarParaPcp((req, usuario) => chamarPcp('DELETE', `/api/problematicos/prints/${idPositivo(req.params.id)}`, usuario), 'Erro ao remover o print.'));

  // Clientes / Defeitos > anexos (imagem ou PDF).
  app.post('/api/problematicos/defeitos/:id/anexos', repassarParaPcp((req, usuario) => chamarPcp('POST', `/api/problematicos/defeitos/${idPositivo(req.params.id)}/anexos`, usuario, req.body || {}), 'Erro ao anexar o arquivo.'));
  app.get('/api/problematicos/anexos/:id', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      const anexo = await buscarAnexoNoPcp(idPositivo(req.params.id), (sessao?.nome || sessao?.email || 'Intranet').trim());
      res.set({ 'Content-Type': anexo.tipo, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=3600' }).send(anexo.dados);
    } catch (error: any) {
      if (!(error instanceof ErroProblematicos)) console.error('Erro ao buscar o anexo:', error);
      res.status(error instanceof ErroProblematicos ? error.status : 500).json({ error: error instanceof ErroProblematicos ? error.message : 'Erro ao buscar o anexo.' });
    }
  });
  app.delete('/api/problematicos/anexos/:id', repassarParaPcp((req, usuario) => chamarPcp('DELETE', `/api/problematicos/anexos/${idPositivo(req.params.id)}`, usuario), 'Erro ao remover o anexo.'));
  app.post('/api/problematicos/:tipo', repassarParaPcp((req, usuario) => chamarPcp('POST', `/api/problematicos/${tipoProblematico(req.params.tipo)}`, usuario, req.body || {}), 'Erro ao cadastrar o registro.'));
  app.patch('/api/problematicos/:tipo/:id', repassarParaPcp((req, usuario) => chamarPcp('PATCH', `/api/problematicos/${tipoProblematico(req.params.tipo)}/${idPositivo(req.params.id)}`, usuario, req.body || {}), 'Erro ao atualizar o registro.'));
  app.delete('/api/problematicos/:tipo/:id', repassarParaPcp((req, usuario) => chamarPcp('DELETE', `/api/problematicos/${tipoProblematico(req.params.tipo)}/${idPositivo(req.params.id)}`, usuario), 'Erro ao excluir o registro.'));

  // Dashboard > Mapa: pedidos do período por cidade e estado do cliente. Responde na hora com o que já está guardado.
  app.get('/api/dashboard/mapa', async (req, res) => {
    try {
      if (req.query.modo === 'a-entregar') return res.json(await montarRespostaMapaAEntregar(req.query.atualizar === '1'));
      res.json(await montarRespostaMapa(validarPeriodoMapa(req.query.inicio, req.query.fim)));
    } catch (error: any) {
      console.error('Erro ao montar o mapa de pedidos:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao montar o mapa de pedidos.', details: error.message });
    }
  });

  app.get('/api/financeiro/relatorio/pdf', async (req, res) => {
    try {
      const mes = req.query.mes as string | undefined;
      if (mes && !/^\d{4}-\d{2}$/.test(mes)) {
        return res.status(400).json({ error: 'mes inválido (use o formato AAAA-MM)' });
      }
      const resumo = await getResumoFinanceiro(mes);

      const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="relatorio-financeiro-${resumo.mesReferencia}.pdf"`);
      doc.pipe(res);
      gerarPdfRelatorioFinanceiro(doc, {
        periodoRotulo: rotuloMesFinanceiro(resumo.mesReferencia),
        resumo,
        atualizadoEm: new Date(resumo.atualizadoEm).toLocaleString('pt-BR'),
      });
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar PDF do relatório financeiro:', error);
      res.status(500).json({ error: 'Erro ao gerar PDF', details: error.message });
    }
  });

  app.get('/api/financeiro/relatorio-detalhado/pdf', async (req, res) => {
    try {
      const dia = validarDataIsoQuery(req.query.dia, 'dia');
      const mes = dia.slice(0, 7);
      const resumo = await getResumoFinanceiro(mes);

      const recebido = resumo.contasConcluidas.filter((c) => c.tipo === 'receber' && dataBrParaIso(c.dataBaixa) === dia);
      const pago = resumo.contasConcluidas.filter((c) => c.tipo === 'pagar' && dataBrParaIso(c.dataBaixa) === dia);
      const totalRecebido = recebido.reduce((s, c) => s + c.valor, 0);
      const totalPago = pago.reduce((s, c) => s + c.valor, 0);
      // Meta 70% da receita do dia — mesmo cálculo do card "Matéria Prima" no frontend.
      const valorMateriaPrima = 0.7 * totalRecebido;

      const [ano, mesNum, diaNum] = dia.split('-').map(Number);
      const diaRotulo = new Date(ano, mesNum - 1, diaNum).toLocaleDateString('pt-BR', { dateStyle: 'long' });

      const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="relatorio-detalhado-${dia}.pdf"`);
      doc.pipe(res);
      gerarPdfRelatorioDetalhado(doc, {
        diaRotulo,
        recebido,
        totalRecebido,
        pago,
        totalPago,
        valorMateriaPrima,
        composicao: COMPOSICAO_MATERIA_PRIMA,
        atualizadoEm: new Date(resumo.atualizadoEm).toLocaleString('pt-BR'),
      });
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar PDF do relatório detalhado:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao gerar PDF', details: error.message });
    }
  });

  app.get('/api/producao/kanban', async (_req, res) => {
    try {
      const dado = await getKanbanProducao();
      res.json(dado);
    } catch (error: any) {
      console.error('Erro ao buscar kanban de produção no Apontamento:', error);
      res.status(500).json({ error: 'Erro ao buscar dados do Apontamento de Produção', details: error.message });
    }
  });

  // Situação de cada pedido na fábrica (cores da Programação). Só números de pedido e setores. A tela da Programação PCP
  // lê pela rota dela, que vale para quem tem qualquer visão (sem precisar do módulo Produção).
  const andamentoDosPedidos = async (_req: express.Request, res: express.Response) => {
    try {
      const quadro = await getKanbanProducao(true);
      res.json({ pedidos: andamentoPorPedido(quadro), atualizadoEm: quadro.atualizadoEm });
    } catch (error: any) {
      console.error('Erro ao buscar o andamento dos pedidos no Apontamento:', error);
      res.status(502).json({ error: 'Erro ao buscar dados do Apontamento de Produção' });
    }
  };
  app.get('/api/producao/andamento-pedidos', andamentoDosPedidos);
  app.get('/api/dashboard/programacao/andamento-pedidos', andamentoDosPedidos);

  app.get('/api/pedidos-gestao', async (req, res) => {
    try {
      res.json(await listarPedidosGestao(req.query.atualizar === '1'));
    } catch (error: any) {
      console.error('Erro ao buscar gestão de pedidos:', error);
      res.status(error.status || 500).json({ error: error.message || 'Erro ao buscar os pedidos.' });
    }
  });

  app.patch('/api/pedidos-gestao/:id', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'Pedido inválido.' });
      const usuario = sessao.nome || nomePorEmail(sessao.email);
      res.json(await atualizarPedidoGestao(id, req.body || {}, usuario));
    } catch (error: any) {
      console.error('Erro ao atualizar gestão de pedido:', error);
      res.status(error.status || 500).json({ error: error.message || 'Erro ao atualizar o pedido.' });
    }
  });

  app.get('/api/producao/planejamento', async (_req, res) => {
    try {
      const dado = await getPlanejamentoProducao();
      res.json(dado);
    } catch (error: any) {
      console.error('Erro ao buscar planejamento de produção no Apontamento:', error);
      res.status(500).json({ error: 'Erro ao buscar dados do Apontamento de Produção', details: error.message });
    }
  });

  app.get('/api/producao/planejamento/pdf', async (req, res) => {
    try {
      const inicio = validarDataIsoQuery(req.query.inicio, 'inicio');
      const fim = validarDataIsoQuery(req.query.fim, 'fim');
      const rotulo = (req.query.rotulo as string) || `${inicio} a ${fim}`;
      const todos = await getPlanejamentoProducao();
      const itens = todos.filter((item) => item.data >= inicio && item.data <= fim);

      const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="planejamento-producao-${inicio}-a-${fim}.pdf"`);
      doc.pipe(res);
      gerarPdfPlanejamentoProducao(doc, { periodoRotulo: rotulo, itens, atualizadoEm: new Date().toLocaleString('pt-BR') });
      doc.end();
    } catch (error: any) {
      console.error('Erro ao gerar PDF do planejamento de produção:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao gerar PDF', details: error.message });
    }
  });

  app.get('/api/producao/relatorio', async (req, res) => {
    try {
      const inicio = validarDataIsoQuery(req.query.inicio, 'inicio');
      const fim = validarDataIsoQuery(req.query.fim, 'fim');
      const dado = await getRelatorioProducao(inicio, fim);
      res.json(dado);
    } catch (error: any) {
      console.error('Erro ao buscar relatório de produção no Apontamento:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao buscar dados do Apontamento de Produção', details: error.message });
    }
  });

  app.get('/api/producao/relatorio/pdf', async (req, res) => {
    try {
      const inicio = validarDataIsoQuery(req.query.inicio, 'inicio');
      const fim = validarDataIsoQuery(req.query.fim, 'fim');
      const rotulo = (req.query.rotulo as string) || `${inicio} a ${fim}`;
      const resp = await fetch(getPdfRelatorioProducaoUrl(inicio, fim, rotulo));
      if (!resp.ok) throw new Error(`Apontamento de Produção respondeu ${resp.status}`);
      const buffer = Buffer.from(await resp.arrayBuffer());
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="relatorio-producao-${inicio}-a-${fim}.pdf"`);
      res.send(buffer);
    } catch (error: any) {
      console.error('Erro ao baixar PDF do relatório de produção:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao gerar PDF', details: error.message });
    }
  });

  // Dashboard > Financeiro > Placas de EPS: lançamentos do Apontamento de Produção (blocos usados e placas produzidas).
  app.get('/api/financeiro/eps', async (req, res) => {
    try {
      const inicio = validarDataIsoQuery(req.query.inicio, 'inicio');
      const fim = validarDataIsoQuery(req.query.fim, 'fim');
      const eps = await buscarEps(inicio, fim);
      // Junto com os lançamentos vão as confirmações de transferência do Caixa 2 (quem confirmou e quando).
      res.json({ ...eps, transferencias: await transferenciasDe(eps.lancamentos.map((l) => l.id)) });
    } catch (error: any) {
      console.error('Erro ao buscar as placas de EPS no Apontamento:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Não foi possível ler as placas de EPS no Apontamento de Produção.' });
    }
  });

  // Confirma (ou desfaz) que o financeiro transferiu o Caixa 2 de lançamentos do período.
  app.post('/api/financeiro/eps/caixa2', async (req, res) => {
    try {
      const inicio = validarDataIsoQuery(req.body?.inicio, 'inicio');
      const fim = validarDataIsoQuery(req.body?.fim, 'fim');
      const sessao = await obterSessao(req);
      res.json(await marcarTransferencia(inicio, fim, req.body?.ids, req.body?.transferido, (sessao?.nome || sessao?.email || 'Intranet').trim()));
    } catch (error: any) {
      if (!(error instanceof ErroCaixa2) && !error.status) console.error('Erro ao confirmar o Caixa 2 das placas de EPS:', error);
      res.status(error instanceof ErroCaixa2 || error.status ? error.status || 400 : 500).json({ error: error instanceof ErroCaixa2 || error.status ? error.message : 'Não foi possível salvar a confirmação.' });
    }
  });

  // Dashboard > Financeiro > Comissões Fábrica: pedidos do mês dos vendedores da fábrica (Nomus) e os campos digitados à mão.
  const erroComissoes = (res: express.Response, error: any, mensagem: string) => {
    const conhecido = error instanceof ErroComissoes;
    if (!conhecido) console.error(mensagem, error);
    res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : mensagem });
  };
  app.get('/api/financeiro/comissoes-fabrica', async (req, res) => {
    try {
      res.json(await montarComissoesFabrica(validarMesComissoes(req.query.mes)));
    } catch (error: any) {
      erroComissoes(res, error, 'Não foi possível carregar as comissões da fábrica.');
    }
  });
  const nomeDoUsuario = async (req: express.Request) => {
    const sessao = await obterSessao(req);
    return (sessao?.nome || sessao?.email || 'Intranet').trim();
  };
  app.put('/api/financeiro/comissoes-fabrica/termo', async (req, res) => {
    try {
      await salvarTermoAceite(req.body?.mes, req.body?.codigo, req.body?.valor, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroComissoes(res, error, 'Não foi possível salvar o termo de aceite.');
    }
  });
  // Comissões como estão nas planilhas das lojas: o administrador envia o arquivo gerado pelo banco local.
  app.get('/api/financeiro/comissoes-lojas', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      res.json({ guardado: await lerComissoesLojas(), podeEnviar: !!sessao?.administrador });
    } catch (error: any) {
      erroComissoes(res, error, 'Não foi possível carregar as comissões das planilhas.');
    }
  });
  app.put('/api/financeiro/comissoes-lojas', exigirAdministrador, async (req, res) => {
    try {
      const guardado = await salvarComissoesLojas(req.body, await nomeDoUsuario(req));
      res.json({ ok: true, pedidos: guardado.dados.pedidos.length });
    } catch (error: any) {
      if (error instanceof ArquivoInvalido) return res.status(400).json({ error: error.message });
      erroComissoes(res, error, 'Não foi possível salvar as comissões das planilhas.');
    }
  });
  app.put('/api/financeiro/comissoes-fabrica/ajuste', async (req, res) => {
    try {
      await salvarAjuste(req.body?.mes, req.body?.vendedor, req.body?.valor, req.body?.observacao, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroComissoes(res, error, 'Não foi possível salvar o ajuste.');
    }
  });

  // Dashboard > Financeiro > Cancelados: pedidos cancelados do mês atual e dos dois anteriores.
  const erroCancelados = (res: express.Response, error: any, mensagem: string) => {
    const conhecido = error instanceof ErroCancelados;
    if (!conhecido) console.error(mensagem, error?.message ?? error);
    res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : mensagem });
  };
  app.get('/api/financeiro/cancelados', async (req, res) => {
    try {
      if (req.query.atualizar === '1') await cancelados.atualizar();
      res.json(await cancelados.montar());
    } catch (error: any) {
      erroCancelados(res, error, 'Não foi possível carregar os pedidos cancelados.');
    }
  });
  app.put('/api/financeiro/cancelados/data', async (req, res) => {
    try {
      await cancelados.informarData(req.body?.numero, req.body?.data, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroCancelados(res, error, 'Não foi possível salvar a data.');
    }
  });

  app.put('/api/financeiro/cancelados/cadastrado', async (req, res) => {
    try {
      await cancelados.informarCadastrado(req.body?.numero, req.body?.valor, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroCancelados(res, error, 'Não foi possível salvar o valor.');
    }
  });
  app.put('/api/financeiro/cancelados/remover', async (req, res) => {
    try {
      await cancelados.removerDaTela(req.body?.numero, req.body?.remover, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroCancelados(res, error, 'Não foi possível atualizar a lista.');
    }
  });

  // Dashboard > Financeiro > Fluxo de Caixa: o que entrou de dinheiro dos pedidos em cada dia.
  app.get('/api/financeiro/fluxo-caixa/vendas', async (req, res) => {
    try {
      res.json(await fluxoDeCaixa.vendas(req.query.inicio));
    } catch (error: any) {
      const conhecido = error instanceof ErroFluxoDeCaixa;
      if (!conhecido) console.error('Erro no fluxo de caixa:', error?.message ?? error);
      res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : 'Não foi possível carregar as vendas do período.' });
    }
  });

  const erroDoFluxo = (res: express.Response, error: any, mensagem: string) => {
    const conhecido = error instanceof ErroFluxoDeCaixa;
    if (!conhecido) console.error(mensagem, error?.message ?? error);
    res.status(conhecido ? error.status : 500).json({ error: conhecido ? error.message : mensagem });
  };
  app.get('/api/financeiro/fluxo-caixa/recebiveis', async (_req, res) => {
    try {
      res.json(await fluxoDeCaixa.recebiveis());
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível carregar os recebíveis da programação.');
    }
  });

  app.get('/api/financeiro/fluxo-caixa/materia-prima', async (req, res) => {
    try {
      res.json(await fluxoDeCaixa.materiaPrimaPaga(req.query.inicio));
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível carregar a matéria prima paga.');
    }
  });

  app.get('/api/financeiro/fluxo-caixa/materia-prima-a-pagar', async (_req, res) => {
    try {
      res.json(await fluxoDeCaixa.materiaPrimaAPagar());
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível carregar a matéria prima a pagar.');
    }
  });

  app.put('/api/financeiro/fluxo-caixa/materia-prima-sem-baixa', async (req, res) => {
    try {
      await fluxoDeCaixa.marcarPaga(req.body?.id, req.body?.dia, await nomeDoUsuario(req));
      res.json({ ok: true });
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível salvar o pagamento.');
    }
  });

  app.get('/api/financeiro/fluxo-caixa/saldo', async (req, res) => {
    try {
      res.json(await fluxoDeCaixa.saldo(req.query.data));
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível carregar o saldo inicial.');
    }
  });
  app.put('/api/financeiro/fluxo-caixa/saldo', async (req, res) => {
    try {
      res.json(await fluxoDeCaixa.informarSaldo(req.body?.data, req.body?.valor, await nomeDoUsuario(req)));
    } catch (error: any) {
      erroDoFluxo(res, error, 'Não foi possível salvar o saldo inicial.');
    }
  });

  app.get('/api/financeiro/previsao-ia', async (req, res) => {
    try {
      const mes = req.query.mes as string | undefined;
      if (mes && !/^\d{4}-\d{2}$/.test(mes)) {
        return res.status(400).json({ error: 'mes inválido (use o formato AAAA-MM)' });
      }
      const resumo = await getResumoFinanceiro(mes);

      const contasVencidasReceber = resumo.contasReceber.filter((c) => c.status === 'Vencida');
      const contasVencidasPagar = resumo.contasPagar.filter((c) => c.status === 'Vencida');

      const dadosResumo = `
Mês de referência: ${rotuloMesFinanceiro(resumo.mesReferencia)}
Faturamento do mês: ${resumo.faturamentoMes.toFixed(2)} (variação de ${resumo.variacaoFaturamento.toFixed(1)}% em relação ao mês anterior)
Saldo do mês (recebido - pago, realizado): ${resumo.saldoMes.toFixed(2)}
Total em aberto a receber: ${resumo.totalReceber.toFixed(2)} (${resumo.contasReceber.length} contas)
Total em aberto a pagar: ${resumo.totalPagar.toFixed(2)} (${resumo.contasPagar.length} contas)
Valor vencido a receber: ${resumo.valorVencidoReceber.toFixed(2)}
Taxa de inadimplência: ${resumo.inadimplencia.toFixed(1)}%
Contas a receber vencidas: ${contasVencidasReceber.length}
Contas a pagar vencidas: ${contasVencidasPagar.length}
Fluxo de caixa realizado dos últimos meses (mês: receitas / despesas):
${resumo.fluxoCaixa.map((f) => `- ${f.mes}: R$ ${f.receitas.toFixed(2)} / R$ ${f.despesas.toFixed(2)}`).join('\n')}
`.trim();

      const systemInstruction = `Você é um analista financeiro sênior da GFERRO Siderurgia analisando o fluxo de caixa da empresa.
Com base nos números reais abaixo, escreva uma previsão objetiva em português do Brasil, em TEXTO SIMPLES (sem markdown, sem asteriscos, sem títulos com #), organizada em 3 blocos separados por linha em branco:
1. Tendência esperada para os próximos 30 dias (com base no saldo, faturamento e fluxo de caixa recente).
2. Principais riscos (inadimplência, contas vencidas, concentração de vencimentos).
3. 2 a 3 recomendações objetivas e acionáveis.
Seja direto, use os números fornecidos, e não invente dados que não estão no resumo.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: [{ role: 'user', parts: [{ text: dadosResumo }] }],
        config: { systemInstruction, temperature: 0.4 },
      });

      const previsao = response.text || 'Não foi possível gerar a previsão no momento.';
      res.json({ previsao, geradoEm: new Date().toISOString() });
    } catch (error: any) {
      console.error('Erro ao gerar previsão financeira com IA:', error);
      res.status(500).json({ error: 'Erro ao gerar previsão com IA', details: error.message });
    }
  });

  // Replanejamento LOCAL de data — o Nomus não expõe edição de vencimento via
  // API (ver comentário em reprogramacoes.ts), então isso NUNCA muda nada lá.
  app.post('/api/financeiro/reprogramar', async (req, res) => {
    try {
      const { id, tipo, vencimentoOriginal, novaData } = req.body || {};
      if (!id || (tipo !== 'receber' && tipo !== 'pagar') || !vencimentoOriginal || !novaData) {
        return res.status(400).json({ error: 'Informe id, tipo ("receber" ou "pagar"), vencimentoOriginal e novaData.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(novaData)) {
        return res.status(400).json({ error: 'novaData inválida (use o formato AAAA-MM-DD).' });
      }
      const [ano, mes, dia] = novaData.split('-');
      const novaDataBr = `${dia}/${mes}/${ano}`;
      await salvarReprogramacao(String(id), tipo as TipoConta, vencimentoOriginal, novaDataBr);
      res.json({ ok: true });
    } catch (error: any) {
      console.error('Erro ao salvar replanejamento financeiro:', error);
      res.status(500).json({ error: 'Erro ao salvar replanejamento', details: error.message });
    }
  });

  app.delete('/api/financeiro/reprogramar/:tipo/:id', async (req, res) => {
    try {
      const { tipo, id } = req.params;
      if (tipo !== 'receber' && tipo !== 'pagar') {
        return res.status(400).json({ error: 'tipo inválido (use "receber" ou "pagar").' });
      }
      await removerReprogramacao(id, tipo as TipoConta);
      res.json({ ok: true });
    } catch (error: any) {
      console.error('Erro ao remover replanejamento financeiro:', error);
      res.status(500).json({ error: 'Erro ao remover replanejamento', details: error.message });
    }
  });

  // Programação de contas (Financeiro > Programação) — dado próprio da
  // intranet, protegido pela permissão do módulo "programacao".
  app.get('/api/programacao', async (req, res) => {
    try {
      // Período personalizado (De/Até), podendo cruzar meses.
      if (req.query.inicio !== undefined || req.query.fim !== undefined) {
        const periodo = validarPeriodo(req.query.inicio, req.query.fim);
        const { contas, atualizadoEm } = await montarLinhasPeriodo(periodo, getResumoFinanceiro);
        return res.json({ mes: periodo.meses[0], inicio: periodo.inicio, fim: periodo.fim, atualizadoEm, contas });
      }
      const hoje = new Date();
      const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
      const mes = typeof req.query.mes === 'string' ? req.query.mes : mesAtual;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
        return res.status(400).json({ error: 'mes inválido (use o formato AAAA-MM)' });
      }
      // Contas a pagar vêm do mesmo resumo (em cache) do painel Financeiro.
      const resumo = await getResumoFinanceiro(mes);
      res.json({ mes, atualizadoEm: resumo.atualizadoEm, contas: await montarLinhasProgramacao(resumo, mes) });
    } catch (error: any) {
      console.error('Erro ao listar programação de contas:', error);
      res.status(error.status || 500).json({ error: error.message || 'Erro ao listar as contas.' });
    }
  });
  app.patch('/api/programacao/nomus/:contaId/autorizacao', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const por = sessao.nome || nomePorEmail(sessao.email);
      const autorizacao = await definirAutorizacaoContaNomus(req.params.contaId, req.body?.autorizado, por);
      res.json({ contaId: req.params.contaId, autorizado: autorizacao.autorizado, autorizadoPor: autorizacao.autorizado ? autorizacao.por : null });
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Erro ao salvar a autorização.' });
    }
  });
  app.post('/api/programacao', async (req, res) => {
    try {
      const sessao = await obterSessao(req);
      if (!sessao) return res.status(401).json({ error: 'Não autenticado.' });
      const criador = sessao.nome || nomePorEmail(sessao.email);
      res.status(201).json(await criarContaProgramacao(req.body || {}, criador));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Erro ao cadastrar a conta.' });
    }
  });
  app.patch('/api/programacao/:id', async (req, res) => {
    try {
      res.json(await atualizarContaProgramacao(req.params.id, req.body || {}));
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Erro ao atualizar a conta.' });
    }
  });
  app.delete('/api/programacao/:id', async (req, res) => {
    try {
      await removerContaProgramacao(req.params.id);
      res.status(204).end();
    } catch (error: any) {
      res.status(error.status || 500).json({ error: error.message || 'Erro ao remover a conta.' });
    }
  });

  // Cadastro de funcionários do módulo RH — dado próprio da intranet (ver
  // comentário em funcionarios.ts sobre por que não vem do Nomus).
  app.get('/api/rh/funcionarios', async (_req, res) => {
    try {
      const lista = await listarFuncionarios();
      res.json(lista);
    } catch (error: any) {
      console.error('Erro ao listar funcionários:', error);
      res.status(500).json({ error: 'Erro ao listar funcionários', details: error.message });
    }
  });

  app.post('/api/rh/funcionarios', async (req, res) => {
    try {
      const { nome, cargo, setor, email, telefone, dataAdmissao, dataNascimento, status } = req.body || {};
      if (typeof nome !== 'string' || !nome.trim()) {
        return res.status(400).json({ error: 'Informe o nome do funcionário.' });
      }
      if (typeof cargo !== 'string' || !cargo.trim()) {
        return res.status(400).json({ error: 'Informe o cargo do funcionário.' });
      }
      if (typeof setor !== 'string' || !setor.trim()) {
        return res.status(400).json({ error: 'Informe o setor do funcionário.' });
      }
      const novo = await cadastrarFuncionario({
        nome: nome.trim(),
        cargo: cargo.trim(),
        setor: setor.trim(),
        email: typeof email === 'string' && email.trim() ? email.trim() : undefined,
        telefone: typeof telefone === 'string' && telefone.trim() ? telefone.trim() : undefined,
        dataAdmissao: typeof dataAdmissao === 'string' && dataAdmissao.trim() ? dataAdmissao.trim() : undefined,
        dataNascimento: typeof dataNascimento === 'string' && dataNascimento.trim() ? dataNascimento.trim() : undefined,
        status: status === 'Inativo' ? 'Inativo' : status === 'Férias' ? 'Férias' : 'Ativo',
      });
      res.json(novo);
    } catch (error: any) {
      console.error('Erro ao cadastrar funcionário:', error);
      res.status(500).json({ error: 'Erro ao cadastrar funcionário', details: error.message });
    }
  });

  app.delete('/api/rh/funcionarios/:id', async (req, res) => {
    try {
      await removerFuncionario(req.params.id);
      res.json({ ok: true });
    } catch (error: any) {
      console.error('Erro ao remover funcionário:', error);
      res.status(500).json({ error: 'Erro ao remover funcionário', details: error.message });
    }
  });

  // Enquete ativa do Dashboard ("Enquete da Semana") — cadastrada pelo RH.
  app.get('/api/enquetes/atual', async (_req, res) => {
    try {
      const enquete = await obterEnqueteAtual();
      res.json(enquete);
    } catch (error: any) {
      console.error('Erro ao buscar enquete atual:', error);
      res.status(500).json({ error: 'Erro ao buscar enquete', details: error.message });
    }
  });

  app.post('/api/enquetes', async (req, res) => {
    try {
      const { pergunta, opcoes } = req.body || {};
      if (typeof pergunta !== 'string' || !pergunta.trim()) {
        return res.status(400).json({ error: 'Informe a pergunta da enquete.' });
      }
      const opcoesLimpas = Array.isArray(opcoes)
        ? opcoes.filter((o: unknown): o is string => typeof o === 'string' && o.trim().length > 0).map((o: string) => o.trim())
        : [];
      if (opcoesLimpas.length < 2) {
        return res.status(400).json({ error: 'Informe ao menos 2 opções.' });
      }
      const nova = await criarEnquete({ pergunta: pergunta.trim(), opcoes: opcoesLimpas });
      res.json(nova);
    } catch (error: any) {
      console.error('Erro ao criar enquete:', error);
      res.status(500).json({ error: 'Erro ao criar enquete', details: error.message });
    }
  });

  app.post('/api/enquetes/:id/votar', async (req, res) => {
    try {
      const { opcaoIndex } = req.body || {};
      if (typeof opcaoIndex !== 'number') {
        return res.status(400).json({ error: 'Informe a opção escolhida.' });
      }
      const atualizada = await registrarVoto(req.params.id, opcaoIndex);
      res.json(atualizada);
    } catch (error: any) {
      console.error('Erro ao registrar voto na enquete:', error);
      res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao registrar voto', details: error.message });
    }
  });

  // ---- SAC / Pós-Vendas ----
  // Atendimento externo ao cliente — ver comentário no topo de sac.ts.
  function rotaSac(handler: (req: express.Request, res: express.Response) => Promise<void | express.Response>) {
    return async (req: express.Request, res: express.Response) => {
      try {
        await handler(req, res);
      } catch (error: any) {
        console.error('Erro no SAC:', error);
        res.status(error.status || 500).json({ error: error.status ? error.message : 'Erro ao processar solicitação', details: error.message });
      }
    };
  }

  function usuarioDe(req: express.Request): string {
    const usuario = req.body?.usuario;
    if (typeof usuario !== 'string' || !usuario.trim()) {
      throw Object.assign(new Error('Usuário não informado.'), { status: 400 });
    }
    return usuario.trim();
  }

  const uploadSac = multer({
    storage: multer.diskStorage({
      destination: async (_req, _file, cb) => {
        await mkdir(sac.PASTA_UPLOADS_SAC, { recursive: true });
        cb(null, sac.PASTA_UPLOADS_SAC);
      },
      filename: (_req, file, cb) => {
        cb(null, `${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`);
      },
    }),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  app.get(
    '/api/sac/planilha',
    rotaSac(async (_req, res) => {
      res.json(await obterDadosPlanilhaSac());
    })
  );

  app.post(
    '/api/sac/planilha/atualizar',
    rotaSac(async (_req, res) => {
      res.json(await atualizarDadosPlanilhaSac());
    })
  );

  app.get(
    '/api/sac/atendimentos',
    rotaSac(async (_req, res) => {
      res.json(await sac.listarAtendimentos());
    })
  );

  app.get(
    '/api/sac/atendimentos/:id',
    rotaSac(async (req, res) => {
      res.json(await sac.obterAtendimento(req.params.id));
    })
  );

  app.get(
    '/api/sac/atendimentos/:id/alertas',
    rotaSac(async (req, res) => {
      res.json(await sac.calcularAlertasReincidencia(req.params.id));
    })
  );

  app.post(
    '/api/sac/atendimentos',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      res.json(await sac.criarAtendimento(dados, usuarioDe(req)));
    })
  );

  app.patch(
    '/api/sac/atendimentos/:id',
    rotaSac(async (req, res) => {
      const { usuario, ...patch } = req.body || {};
      res.json(await sac.editarDadosGerais(req.params.id, patch, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/status',
    rotaSac(async (req, res) => {
      if (!req.body?.status) return res.status(400).json({ error: 'Informe o novo status.' });
      res.json(await sac.alterarStatus(req.params.id, req.body.status, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/prioridade',
    rotaSac(async (req, res) => {
      if (!req.body?.prioridade) return res.status(400).json({ error: 'Informe a nova prioridade.' });
      res.json(await sac.alterarPrioridade(req.params.id, req.body.prioridade, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/responsavel',
    rotaSac(async (req, res) => {
      if (!req.body?.responsavel) return res.status(400).json({ error: 'Informe o novo responsável.' });
      res.json(await sac.alterarResponsavel(req.params.id, req.body.responsavel, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/interacoes',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.canal || !dados.tipo || !dados.descricao?.trim()) {
        return res.status(400).json({ error: 'Informe canal, tipo e descrição da interação.' });
      }
      res.json(await sac.adicionarInteracao(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/solicitacoes',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.departamento || !dados.solicitacao?.trim() || !dados.prioridade) {
        return res.status(400).json({ error: 'Informe departamento, solicitação e prioridade.' });
      }
      res.json(await sac.solicitarAnaliseInterna(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/solicitacoes/:solicitacaoId/resposta',
    rotaSac(async (req, res) => {
      const { usuario, ...resposta } = req.body || {};
      if (!resposta.parecer?.trim() || !resposta.responsavel?.trim()) {
        return res.status(400).json({ error: 'Informe o parecer e o responsável pela resposta.' });
      }
      res.json(await sac.responderSolicitacao(req.params.id, req.params.solicitacaoId, resposta, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/procedencia',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.procedencia || !dados.responsavel?.trim()) {
        return res.status(400).json({ error: 'Informe a procedência e o responsável pela análise.' });
      }
      res.json(await sac.definirProcedencia(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/nao-conformidade',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.departamentoResponsavel || !dados.descricao?.trim()) {
        return res.status(400).json({ error: 'Informe o departamento responsável e a descrição da não conformidade.' });
      }
      res.json(await sac.abrirNaoConformidade(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.patch(
    '/api/sac/atendimentos/:id/nao-conformidade',
    rotaSac(async (req, res) => {
      const { usuario, ...patch } = req.body || {};
      res.json(await sac.atualizarNaoConformidade(req.params.id, patch, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/solucao',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.tipo || !dados.descricao?.trim()) {
        return res.status(400).json({ error: 'Informe o tipo e a descrição da solução.' });
      }
      res.json(await sac.definirSolucao(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/solucao/aprovacao',
    rotaSac(async (req, res) => {
      if (typeof req.body?.aprovado !== 'boolean' || !req.body?.aprovador?.trim()) {
        return res.status(400).json({ error: 'Informe a decisão (aprovado) e o aprovador.' });
      }
      res.json(await sac.decidirAprovacaoSolucao(req.params.id, req.body.aprovado, req.body.aprovador, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/encerrar',
    rotaSac(async (req, res) => {
      const { usuario, ...dados } = req.body || {};
      if (!dados.resultado || !dados.clienteConfirmouSolucao || typeof dados.clienteComunicado !== 'boolean') {
        return res.status(400).json({ error: 'Informe o resultado, se o cliente foi comunicado e se confirmou a solução.' });
      }
      res.json(await sac.encerrarAtendimento(req.params.id, dados, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/reabrir',
    rotaSac(async (req, res) => {
      if (!req.body?.motivo?.trim()) return res.status(400).json({ error: 'Informe o motivo da reabertura.' });
      res.json(await sac.reabrirAtendimento(req.params.id, req.body.motivo, usuarioDe(req)));
    })
  );

  app.post(
    '/api/sac/atendimentos/:id/cancelar',
    rotaSac(async (req, res) => {
      if (!req.body?.motivo?.trim()) return res.status(400).json({ error: 'Informe o motivo do cancelamento.' });
      res.json(await sac.cancelarAtendimento(req.params.id, req.body.motivo, usuarioDe(req)));
    })
  );

  app.post('/api/sac/atendimentos/:id/anexos', uploadSac.single('arquivo'), rotaSac(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    const usuario = usuarioDe(req);
    const anexo = {
      nome: req.file.originalname,
      url: `/uploads/sac/${req.file.filename}`,
      tipo: req.file.mimetype,
      tamanho: req.file.size,
      descricao: typeof req.body?.descricao === 'string' && req.body.descricao.trim() ? req.body.descricao.trim() : undefined,
      enviadoPor: usuario,
    };
    res.json(await sac.adicionarAnexo(req.params.id, anexo, usuario));
  }));

  // Vite middleware in dev mode
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor GFERRO Intranet rodando em http://0.0.0.0:${PORT}`);

    // A planilha é a fonte única da visão principal do SAC. Mantém um último
    // snapshot em /app/data e consulta o Google silenciosamente a cada minuto.
    iniciarAtualizacaoAutomaticaPlanilhaSac();

    // Mantém o mês corrente de Vendas aquecido mesmo quando ninguém está com
    // o dashboard aberto. O ciclo é agendado somente depois que a consulta
    // anterior termina, evitando duas varreduras concorrentes no Nomus.
    const intervaloAtualizacaoVendasMs = 3 * 60 * 1000;
    const atualizarVendasContinuamente = async () => {
      const inicio = Date.now();
      try {
        const resultado = await atualizarRankingVendas('mes');
        // Recalcula e persiste também produtos, quantidades e preços médios do
        // painel geral e de todas as unidades. O snapshot anterior continua
        // disponível enquanto esta etapa roda em segundo plano.
        await atualizarResumosVendas('mes');
        const totalPedidos = resultado.ranking.reduce((soma, vendedor) => soma + vendedor.pedidos, 0);
        console.log(
          `[vendas] cache automático atualizado: ${totalPedidos} pedidos em ${((Date.now() - inicio) / 1000).toFixed(1)}s`
        );
      } catch (error) {
        console.error('[vendas] falha na atualização automática; mantendo último cache bom:', error);
      } finally {
        const proximoCiclo = setTimeout(atualizarVendasContinuamente, intervaloAtualizacaoVendasMs);
        proximoCiclo.unref();
      }
    };

    // Reabre imediatamente o último snapshot persistido em /app/data, antes
    // mesmo do primeiro ciclo automático do Nomus. Assim o primeiro usuário
    // após um restart também recebe os KPIs prontos.
    void Promise.allSettled([
      getResumoVendas('mes'),
      ...LOJAS.map((loja) => getResumoVendasPorLoja('mes', loja.id)),
    ]).then((resultados) => {
      const falhas = resultados.filter((resultado) => resultado.status === 'rejected');
      if (falhas.length > 0) {
        console.error(`[vendas] ${falhas.length} snapshot(s) não puderam ser pré-aquecidos; os caches existentes foram preservados.`);
      }
    });

    // Pequeno atraso para não disputar CPU/rede com a inicialização do app.
    const primeiroCiclo = setTimeout(atualizarVendasContinuamente, 10_000);
    primeiroCiclo.unref();

    // Deixa os últimos 3 meses da relação de pedidos prontos (só lê o que ainda não está guardado), depois do
    // primeiro ciclo do mês corrente para não disputar a fila do Nomus com os KPIs.
    const aquecimentoPedidos = setTimeout(() => { void aquecerRelacaoDePedidos(3); }, 2 * 60 * 1000);
    aquecimentoPedidos.unref();

    // Mantém o dashboard de pedidos em aberto atualizado em segundo plano (primeira leitura completa leva minutos).
    iniciarAtualizacaoPedidosAbertos();

    // Mantém o dashboard de entregas atualizado em segundo plano (lê o apontamento de produção e o Nomus).
    iniciarAtualizacaoEntregas();

    // Mantém o fechamento de comissões do mês atual pronto e atualizado em segundo plano (a tela nunca espera o Nomus).
    iniciarAtualizacaoComissoes();
    cancelados.iniciar();
  });
}

startServer();

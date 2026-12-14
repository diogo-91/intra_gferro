import type { RequestHandler } from 'express';

// O servidor da frente (EasyPanel) troca as respostas 502, 503 e 504 por uma página própria ("Not Found"), e a tela perde
// o motivo do erro. Nas respostas JSON da intranet esses códigos saem como 424 (falhou um serviço de que dependemos).
const TROCADOS = new Set([502, 503, 504]);

export const manterMensagemDeErro: RequestHandler = (_req, res, next) => {
  const json = res.json.bind(res);
  res.json = (corpo?: unknown) => {
    if (TROCADOS.has(res.statusCode)) res.status(424);
    return json(corpo);
  };
  next();
};

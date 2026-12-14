import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { manterMensagemDeErro } from './erroVisivel';

test('erro de serviço externo chega à tela com a mensagem, num código que o servidor da frente não troca', async () => {
  const app = express();
  app.use('/api', manterMensagemDeErro);
  app.get('/api/:codigo', (req, res) => { res.status(Number(req.params.codigo)).json({ error: 'motivo' }); });
  const servidor = app.listen(0);
  try {
    const { port } = servidor.address() as { port: number };
    for (const [pedido, recebido] of [[502, 424], [503, 424], [504, 424], [500, 500], [404, 404], [200, 200]]) {
      const r = await fetch(`http://127.0.0.1:${port}/api/${pedido}`);
      assert.equal(r.status, recebido);
      assert.deepEqual(await r.json(), { error: 'motivo' });
    }
  } finally {
    servidor.close();
  }
});

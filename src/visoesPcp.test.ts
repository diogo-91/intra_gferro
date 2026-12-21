import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SubmoduloId } from './modulos';
import { comVisoesLegadas, VISOES_PCP, visoesDaRota } from './visoesPcp';

const base = '/api/dashboard/programacao';

test('cada rota da Programação PCP exige a visão certa', () => {
  assert.deepEqual(visoesDaRota('GET', `${base}?mes=2026-12`), VISOES_PCP);
  assert.deepEqual(visoesDaRota('GET', `${base}/andamento-pedidos`), VISOES_PCP);
  assert.deepEqual(visoesDaRota('POST', `${base}/atualizar-nomus`), VISOES_PCP);
  assert.deepEqual(visoesDaRota('POST', `${base}/agente`), ['pcp:agente']);
  assert.deepEqual(visoesDaRota('GET', `${base}/assistente/abc`), ['pcp:agente']);
  assert.deepEqual(visoesDaRota('GET', `${base}/rolagem`), ['pcp:agente']);
  assert.deepEqual(visoesDaRota('POST', `${base}/rolagem`), ['pcp:agente']);
  assert.deepEqual(visoesDaRota('GET', `${base}/ordens-impressas`), ['pcp:impressas', 'pcp:listas']);
  assert.deepEqual(visoesDaRota('PUT', `${base}/ordens-impressas/3634`), ['pcp:impressas']);
  assert.deepEqual(visoesDaRota('GET', `${base}/listas/cancelados`), ['pcp:listas']);
  for (const [metodo, rota] of [['PUT', '/semana'], ['DELETE', '/semana/2026-12-21'], ['POST', '/transferir'], ['PUT', '/regras'], ['DELETE', '/regras'], ['GET', '/relatorio/pdf?inicio=1'], ['GET', '/rota-nova']]) {
    assert.deepEqual(visoesDaRota(metodo, base + rota), ['pcp:programacao'], `${metodo} ${rota}`);
  }
});

test('quem já tinha a Programação PCP continua vendo tudo; quem já escolheu fica como está', () => {
  assert.deepEqual(comVisoesLegadas({ modulos: ['dashboard-programacao'], submodulos: [] as SubmoduloId[] }).submodulos, VISOES_PCP);
  const outro = comVisoesLegadas({ modulos: ['vendas', 'dashboard-programacao'], submodulos: ['vendas:geral' as const] });
  assert.deepEqual(outro.submodulos, ['vendas:geral', ...VISOES_PCP]);
  const escolhido = { modulos: ['dashboard-programacao'], submodulos: ['pcp:impressas' as const] };
  assert.equal(comVisoesLegadas(escolhido), escolhido);
  const semModulo = { modulos: ['vendas'], submodulos: [] };
  assert.equal(comVisoesLegadas(semModulo), semModulo);
});

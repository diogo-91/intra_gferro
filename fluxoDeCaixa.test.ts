import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { criarFluxoDeCaixa } from './fluxoDeCaixa';
import { agruparPorMes, calcularSaldos, diasDoPeriodo, lerValorEmReais, somarEntradasPorDia } from './src/fluxoDeCaixa';

/** Cada teste com a sua pasta: o cache das leituras é gravado em disco. */
async function emPastaTemporaria(rodar: (pasta: () => string) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'fluxo-'));
  try {
    await rodar(() => dir);
    // Espera a gravação do cache que roda por baixo antes de apagar a pasta.
    await new Promise((r) => setTimeout(r, 50));
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
const programacao = async () => ({ semanas: [] }) as any;
const entregas = async () => [];
const pagamentos = async () => [];
const aPagar = async () => [];

test('período: 100 dias seguidos, agrupados por mês com o ano', () => {
  const dias = diasDoPeriodo('2026-12-01', 100);
  assert.equal(dias.length, 100);
  assert.equal(dias[99], '2027-03-10');
  assert.deepEqual(agruparPorMes(dias).map((m) => [m.nome, m.dias.length]), [['Dezembro 2026', 31], ['Janeiro 2027', 31], ['Fevereiro 2027', 28], ['Março 2027', 10]]);
});

test('vendas do dia: soma o dinheiro que entrou e conta cada pedido uma vez', () => {
  const porDia = somarEntradasPorDia([{ dia: '2026-12-02', numero: 10, valor: 0.1 }, { dia: '2026-12-02', numero: 10, valor: 0.2 }, { dia: '2026-12-02', numero: 11, valor: 100 }, { dia: '2026-12-03', numero: 10, valor: 50 }]);
  assert.deepEqual(porDia, { '2026-12-02': { valor: 100.3, pedidos: 2 }, '2026-12-03': { valor: 50, pedidos: 1 } });
});

test('a tela não espera o Nomus: primeiro "carregando", depois os valores', () => emPastaTemporaria(async (pasta) => {
  const pedidas: string[][] = [];
  const fluxo = criarFluxoDeCaixa({ pagamentos, aPagar, entregas, programacao, pasta, hoje: () => '2026-12-16', nomus: async (inicio, fim) => { pedidas.push([inicio, fim]); return [{ dia: '2026-12-02', numero: 10, valor: 500 }]; } });
  assert.equal((await fluxo.vendas('2026-12-01')).carregando, true);
  await fluxo.ler('2026-12-01');
  const pronto = await fluxo.vendas('2026-12-01');
  assert.deepEqual(pronto.porDia, { '2026-12-02': { valor: 500, pedidos: 1 } });
  assert.deepEqual(pedidas[0], ['2026-12-01', '2026-12-16']);
  assert.deepEqual((await fluxo.vendas('2027-01-01')).porDia, {});
}));

test('falha do Nomus vira erro, e o pedido seguinte tenta de novo', () => emPastaTemporaria(async (pasta) => {
  let vez = 0;
  const fluxo = criarFluxoDeCaixa({ pagamentos, aPagar, entregas, programacao, pasta, hoje: () => '2026-12-16', nomus: async () => { if (++vez === 1) throw new Error('429'); return []; } });
  await fluxo.vendas('2026-12-01');
  await new Promise((r) => setTimeout(r, 30));
  await assert.rejects(fluxo.vendas('2026-12-01'), /Nomus/);
  assert.equal((await fluxo.vendas('2026-12-01')).carregando, true);
  await assert.rejects(fluxo.vendas('ontem'), /data inicial/);
}));

test('saldo final = inicial + vendas + recebíveis − matéria prima − custos, e vira o inicial do dia seguinte', () => {
  const dia = (vendas: number, recebiveis = 0, materiaPrima = 0, custos = 0) => ({ vendas, recebiveis, materiaPrima, custos });
  assert.deepEqual(calcularSaldos(500, [dia(70, 10, 35, 10), dia(0.1), dia(0.2, 0, 1000)]), [{ inicial: 500, final: 535 }, { inicial: 535, final: 535.1 }, { inicial: 535.1, final: -464.7 }]);
});

test('valor digitado em reais', () => {
  assert.equal(lerValorEmReais('R$ 500.000,50'), 500000.5);
  assert.equal(lerValorEmReais('-1200'), -1200);
  assert.equal(lerValorEmReais('  '), null);
  assert.ok(Number.isNaN(lerValorEmReais('12.5')));
});

test('saldo informado fica guardado por dia', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'fluxo-'));
  try {
    const criar = () => criarFluxoDeCaixa({ pagamentos, aPagar, entregas, programacao, pasta: () => dir, hoje: () => '2026-12-16', nomus: async () => [] });
    await criar().informarSaldo('2026-12-16', 1000.456, 'teste');
    assert.deepEqual(await criar().saldo('2026-12-16'), { valor: 1000.46, ultimo: null });
    assert.deepEqual(await criar().saldo('2026-12-17'), { valor: null, ultimo: { data: '2026-12-16', valor: 1000.46 } });
    assert.equal((await criar().informarSaldo('2026-12-16', null, 'teste')).valor, null);
    await assert.rejects(criar().informarSaldo('2026-12-16', 'mil', 'teste'), /válido/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const diaProgramado = (dia: string, ...saldos: number[]) => ({ dia, aReceber: saldos.reduce((a, b) => a + b, 0), pedidos: saldos.map((aReceberNoDia) => ({ aReceberNoDia })) });

test('programado: o "a receber" de cada dia da programação, do mês atual e dos 3 seguintes', () => emPastaTemporaria(async (pasta) => {
  const meses: string[] = [];
  const porMes: Record<string, unknown> = { '2026-12': { semanas: [{ dias: [diaProgramado('2026-12-16', 100, 0, 50), diaProgramado('2026-12-17', 0)] }] }, '2027-02': { semanas: [{ dias: [diaProgramado('2027-02-01', 7)] }] } };
  const fluxo = criarFluxoDeCaixa({ pagamentos, aPagar, entregas, pasta, hoje: () => '2026-12-16', nomus: async () => [], programacao: async (mes) => { meses.push(mes); return (porMes[mes] ?? { semanas: [] }) as any; } });
  const { atualizadoEm, ...lido } = await fluxo.recebiveis();
  assert.ok(atualizadoEm);
  assert.deepEqual(lido, { porDia: { '2026-12-16': { valor: 150, pedidos: 2 }, '2027-02-01': { valor: 7, pedidos: 1 } }, de: '2026-12-16', ate: '2027-02-01', atualizando: false });
  assert.deepEqual(meses, ['2026-12', '2027-01', '2027-02', '2027-03']);
  await fluxo.recebiveis();
  assert.equal(meses.length, 4, 'o que acabou de ser lido não é pedido de novo');
}));

test('cache: depois de reiniciar, responde com o guardado e relê por baixo o que venceu', () => emPastaTemporaria(async (pasta) => {
  const antes = { atualizadoEm: Date.now() - 3_600_000, dados: { porDia: { '2026-12-16': { valor: 10, pedidos: 1 } }, de: '2026-12-16', ate: '2026-12-16' } };
  await writeFile(path.join(pasta(), 'fluxo-de-caixa-cache.json'), JSON.stringify({ vendas: { '2026-12-16': { atualizadoEm: antes.atualizadoEm, entradas: [{ dia: '2026-12-16', numero: 10, valor: 5 }] } }, recebiveis: antes }));
  let pedidos = 0;
  const fora = async (): Promise<never> => { pedidos++; throw new Error('fora do ar'); };
  const fluxo = criarFluxoDeCaixa({ pagamentos, aPagar, entregas, pasta, hoje: () => '2026-12-16', nomus: fora, programacao: fora });
  const programado = await fluxo.recebiveis();
  assert.equal(programado.porDia['2026-12-16'].valor, 10);
  assert.equal(programado.atualizando, true);
  assert.equal((await fluxo.vendas('2026-12-16')).porDia['2026-12-16'].valor, 5);
  await new Promise((r) => setTimeout(r, 30));
  const feitos = pedidos;
  // Com o serviço fora, segue mostrando o guardado, sem insistir a cada pedido.
  assert.equal((await fluxo.recebiveis()).atualizando, false);
  assert.equal((await fluxo.vendas('2026-12-16')).porDia['2026-12-16'].valor, 5);
  assert.equal(pedidos, feitos);
}));

test('recebido na entrega sai das vendas, no dia em que o dinheiro entrou, sem somar duas vezes', () => emPastaTemporaria(async (pasta) => {
  const nomus = async () => [
    { dia: '2026-12-10', numero: 1, valor: 500 }, // sinal do pedido 1
    { dia: '2026-12-16', numero: 1, valor: 430 }, // pago na entrega
    { dia: '2026-12-16', numero: 2, valor: 100 }, // venda sem entrega
    { dia: '2026-12-15', numero: 3, valor: 70 }, // entregue no dia 14, pago no dia 15
  ];
  const recebidos = async () => [
    { dia: '2026-12-16', numero: 1, valor: 430 }, { dia: '2026-12-16', numero: 1, valor: 430 },
    { dia: '2026-12-14', numero: 3, valor: 90 },
  ];
  const fluxo = criarFluxoDeCaixa({ pagamentos, aPagar, entregas: recebidos, programacao, pasta, hoje: () => '2026-12-16', nomus });
  await fluxo.ler('2026-12-01');
  const lido = await fluxo.vendas('2026-12-01');
  assert.deepEqual(lido.porDia, { '2026-12-10': { valor: 500, pedidos: 1 }, '2026-12-16': { valor: 100, pedidos: 1 } });
  assert.deepEqual(lido.naEntrega, { '2026-12-16': { valor: 430, pedidos: 1 }, '2026-12-15': { valor: 70, pedidos: 1 } });
}));

test('matéria prima: o pago no dia do pagamento; o a pagar, de hoje em diante', () => emPastaTemporaria(async (pasta) => {
  const fluxo = criarFluxoDeCaixa({
    entregas, programacao, pasta, hoje: () => '2026-12-16', nomus: async () => [],
    pagamentos: async () => [{ dia: '2026-12-16', valor: 0.1 }, { dia: '2026-12-16', valor: 0.2 }],
    aPagar: async () => [{ id: 'a', fornecedor: 'X', vencimento: '10/12/2026', valor: 50 }, { id: 'b', fornecedor: 'Y', vencimento: '18/12/2026', valor: 1000 }],
  });
  assert.equal((await fluxo.materiaPrimaPaga('2026-12-16')).carregando, true);
  assert.equal((await fluxo.materiaPrimaAPagar()).carregando, true);
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual((await fluxo.materiaPrimaPaga('2026-12-16')).porDia, { '2026-12-16': { valor: 0.3, contas: 2 } });
  assert.deepEqual((await fluxo.materiaPrimaAPagar()).porDia, { '2026-12-18': { valor: 1000, contas: 1 } });
}));

test('conta paga sem baixa: entra no pago, sai do a pagar e não conta de novo quando a baixa chega', () => emPastaTemporaria(async (pasta) => {
  const aberta = async () => [{ id: '7', fornecedor: 'Y', vencimento: '18/12/2026', valor: 3840 }];
  const criar = (pagos: () => Promise<{ dia: string; valor: number; conta?: string }[]>) => criarFluxoDeCaixa({ entregas, programacao, pasta, hoje: () => '2026-12-16', nomus: async () => [], pagamentos: pagos, aPagar: aberta });
  const fluxo = criar(async () => []);
  await fluxo.materiaPrimaPaga('2026-12-16');
  await fluxo.materiaPrimaAPagar();
  await new Promise((r) => setTimeout(r, 80));
  await assert.rejects(fluxo.marcarPaga('7', '2026-12-17', 'teste'), /até hoje/);
  await fluxo.marcarPaga('7', '2026-12-16', 'teste');
  assert.deepEqual((await fluxo.materiaPrimaPaga('2026-12-16')).porDia, { '2026-12-16': { valor: 3840, contas: 1 } });
  assert.deepEqual((await fluxo.materiaPrimaAPagar()).porDia, {});
  // Com a baixa no Nomus (pagamento da mesma conta), vale só o do Nomus.
  const depois = criar(async () => [{ dia: '2026-12-16', valor: 3840, conta: '7' }]);
  await new Promise((r) => setTimeout(r, 50));
  const cacheAntigo = path.join(pasta(), 'fluxo-de-caixa-cache.json');
  await writeFile(cacheAntigo, JSON.stringify({ vendas: {}, pagamentos: { '2026-12-16': { atualizadoEm: Date.now(), saidas: [{ dia: '2026-12-16', valor: 3840, conta: '7' }] } } }));
  const lido = await depois.materiaPrimaPaga('2026-12-16');
  assert.deepEqual(lido.porDia, { '2026-12-16': { valor: 3840, contas: 1 } });
  assert.deepEqual(lido.semBaixa, []);
  await depois.marcarPaga('7', null, 'teste');
}));

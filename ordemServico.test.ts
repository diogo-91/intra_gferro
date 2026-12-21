import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { materiaisDoProdutoNaOrdem, montarTexto, sugerirTinta, type ItemOS, type MaterialOS } from './src/ordemServico';
import { consultarPedido, criarOrdens, escolherRoteiro, faltaNoRoteiro, listarRegistros } from './ordemServico';

const tinta = (codigo: string, descricao: string): MaterialOS => ({ codigo, descricao, unidade: 'KG', porUnidade: 0.2 });
const TINTAS = [
  tinta('0549', 'TINTA PRETO FOSCO - RAL - 9005 = PFN 001'),
  tinta('0550', 'TINTA PRETO BRILHANTE - PPS 20901- RAL - 9005 = PBN 001'),
  tinta('0542', 'TINTA BRANCA BRILHANTE LISO RAL9003 PBS10068 - M2'),
  tinta('0543', 'TINTA CERÂMICA MARROM BRILHANTE - PMS 10004 - RAL  8023 = PBM 011'),
];

test('sugere a tinta pelo texto do pedido, e não adivinha quando há dúvida', () => {
  assert.deepEqual(sugerirTinta('6 X 3,50 PRETO FOSCO 2 LADOS', TINTAS), { codigo: '0549', lados: 2 });
  assert.deepEqual(sugerirTinta('PINTURA EXTERNA BRANCO', TINTAS), { codigo: '0542', lados: 1 });
  assert.deepEqual(sugerirTinta('50x 9000\n2 faces brancas', TINTAS), { codigo: '0542', lados: 2 });
  assert.deepEqual(sugerirTinta('PINTURA BRANCA', TINTAS, 'TELHA SIMPLES - DUAS FACES PINTADAS'), { codigo: '0542', lados: 2 });
  assert.equal(sugerirTinta('PINTURA PRETA', TINTAS), null); // fosco ou brilhante?
  assert.equal(sugerirTinta('BANCO INTERNO E PRETO FOSCO EXTERNO\nBRANCO', TINTAS), null); // duas cores
  assert.equal(sugerirTinta('MEDIDA 5 X 6,40', TINTAS), null);
});

test('texto da ordem: pedido, cliente, a receber e material por quantidade', () => {
  const item = { medidas: '6 X 3,50 PRETO FOSCO 2 LADOS', entrega: '17/11/2026', quantidade: '21', materiais: [{ codigo: '0615', descricao: 'COLA PARA TELHA', unidade: 'UNID', porUnidade: 0.2 }], opcoes: TINTAS } as ItemOS;
  const texto = montarTexto({ codigo: 'PD 02138', cliente: 'CLIENTE X', cidade: 'Sorocaba - SP', aReceber: 2679 }, item, [{ codigo: '0549', lados: 2 }]);
  assert.equal(texto, [
    '6 X 3,50 PRETO FOSCO 2 LADOS', '', 'PEDIDO: PD 02138', 'CLIENTE: CLIENTE X', 'CIDADE: Sorocaba - SP', 'ENTREGA: 17/11/2026', 'A RECEBER: R$ 2.679,00',
    '', 'MATERIAL:', 'COLA PARA TELHA: 4,2 UNID', 'TINTA PRETO FOSCO - RAL - 9005 = PFN 001: 8,4 KG',
  ].join('\r\n'));
});

test('busca o pedido, cria uma vez, registra e não repete sem confirmação', async () => {
  const enviadas: any[] = [];
  let falhar = 0;
  let contas: unknown[] = [];
  const nomus = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    const q = url.searchParams.get('query') ?? '';
    const responder = (status: number, corpo: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
    if (req.method === 'POST' && url.pathname === '/ordens') {
      let corpo = '';
      req.on('data', (p) => (corpo += p));
      req.on('end', () => {
        if (falhar) return responder(falhar, { descricao: 'falhou', erros: [{ mensagem: 'Já existe uma ordem com este nome.' }] });
        enviadas.push(JSON.parse(corpo));
        responder(200, { id: 9000 + enviadas.length, nome: `${enviadas.at(-1).nome} - 001` });
      });
      return;
    }
    if (url.pathname === '/pedidos') return responder(200, [{ id: 2182, idEmpresa: 3, codigoPedido: 'PD 02138', idPessoaCliente: 7, valorTotal: '2.679,00', itensPedido: [
      { id: 4458, idProduto: 152, item: '00010', quantidade: '21', dataEntrega: '17/11/2026 00:00:00', informacoesAdicionaisProduto: '6 X 3,50 PRETO FOSCO 2 LADOS' },
      { id: 4459, idProduto: 800, item: '00020', quantidade: '10', dataEntrega: '17/11/2026 00:00:00' },
    ] }]);
    if (url.pathname === '/pessoas/7') return responder(200, { nome: 'CLIENTE X', municipio: 'Sorocaba', uf: 'SP' });
    if (url.pathname === '/contasReceber') return responder(200, contas);
    if (url.pathname === '/ordens') return responder(200, []);
    if (url.pathname.startsWith('/produtos/')) return responder(200, { descricao: `PRODUTO ${url.pathname.split('/')[2]}`, siglaUnidadeMedida: 'M2' });
    if (url.pathname === '/roteirosProduto') return responder(200, q === 'produto.id==152' ? [{ id: 525, ativo: true, operacoes: op(1) }, { id: 526, ativo: true, operacoes: op(1, 7, 8) }] : []);
    if (url.pathname === '/componentesListaMateriais') return responder(200, q === 'produtoPai.id=152' ? [
      { qtdeNecessaria: '0,2', listaMateriais: { id: 251, padrao: true, qtdeBase: '1' }, produtoComponente: { id: 617, codigo: '0615', descricao: 'COLA PARA TELHA' } },
      { qtdeNecessaria: '0,2', opcional: true, listaMateriais: { id: 251, padrao: true, qtdeBase: '1' }, produtoComponente: { id: 551, codigo: '0549', descricao: 'TINTA PRETO FOSCO' } },
    ] : []);
    responder(404, {});
  });
  await new Promise<void>((r) => nomus.listen(0, r));
  const pasta = mkdtempSync(path.join(tmpdir(), 'os-'));
  process.env.NOMUS_BASE_URL = `http://127.0.0.1:${(nomus.address() as any).port}`;
  process.env.NOMUS_API_KEY = 'teste';
  process.env.ORDENS_SERVICO_ARQUIVO = path.join(pasta, 'ordens.json');
  const quem = { nome: 'Teste', email: 'teste@x.test' };
  try {
    const pedido = await consultarPedido('2138');
    assert.equal(pedido.aReceber, 2679); // sem nenhuma conta lançada: vale o total do pedido
    // entrada paga (status true) e parcela em aberto (status false): vale o saldo do que está em aberto
    contas = [
      { idEmpresa: 3, descricaoLancamento: 'Pedido PD 02138 - Parcela 1 de 2', status: true, valorReceber: '1.875,30', valorRecebido: '1.875,30', saldoReceber: '0,00' },
      { idEmpresa: 3, descricaoLancamento: 'Pedido PD 02138 - Parcela 2 de 2', status: false, valorReceber: '803,70', valorRecebido: '0,00', saldoReceber: '803,70' },
    ];
    assert.equal((await consultarPedido(2138)).aReceber, 803.7);
    assert.equal(pedido.itens[0].bloqueio, null);
    assert.deepEqual(pedido.itens[0].etapasFaltando, []);
    assert.deepEqual(pedido.itens[0].opcoes.map((o) => o.codigo), ['0549']);
    assert.match(pedido.itens[1].bloqueio!, /sem roteiro/);

    await assert.rejects(criarOrdens({ numero: 2138, itens: [{ idItem: 4459, texto: 'x' }] }, quem), /roteiro/);
    const [criada] = await criarOrdens({ numero: 'PD 02138', itens: [{ idItem: 4458, texto: 'linha 1\nlinha 2' }] }, quem);
    assert.equal(criada.status, 'criada');
    assert.equal(criada.idOrdem, 9001);
    assert.equal(enviadas[0].informacoesAdicionaisProduto, 'linha 1\r\nlinha 2');
    assert.deepEqual([enviadas[0].idRoteiroProducao, enviadas[0].idListaMateriais, enviadas[0].quantidade, enviadas[0].dataEntrega], [526, 251, '21', '17/11/2026']);

    await assert.rejects(criarOrdens({ numero: 2138, itens: [{ idItem: 4458, texto: 'x' }] }, quem), /já tem ordem/);
    falhar = 400;
    const [recusada] = await criarOrdens({ numero: 2138, itens: [{ idItem: 4458, texto: 'x' }], repetir: true }, quem);
    assert.equal(recusada.status, 'erro');
    assert.equal(recusada.erro, 'O Nomus respondeu 400: Já existe uma ordem com este nome.');
    falhar = 500;
    assert.equal((await criarOrdens({ numero: 2138, itens: [{ idItem: 4458, texto: 'x' }], repetir: true }, quem))[0].status, 'incerta');
    assert.equal(enviadas.length, 1);
    assert.deepEqual((await listarRegistros()).map((r) => r.status), ['incerta', 'erro', 'criada']);
    assert.match((await consultarPedido('2138')).itens[0].jaCriadas.join(), /nº 9001/);
  } finally {
    nomus.close();
    rmSync(pasta, { recursive: true, force: true });
  }
});

const op = (...centros: number[]) => centros.map((idCentroTrabalhoPlanejado) => ({ idCentroTrabalhoPlanejado }));

test('roteiro: vale o ativo que tem expedição e logística; sem nenhum, avisa o que falta', () => {
  const soCorte = { id: 1, ativo: true, operacoes: op(1) };
  const completo = { id: 2, ativo: true, operacoes: op(1, 7, 8) };
  assert.equal(escolherRoteiro([soCorte, completo]).id, 2);
  assert.equal(escolherRoteiro([{ ...completo, ativo: false }, soCorte]).id, 1);
  assert.equal(escolherRoteiro([]), null);
  assert.deepEqual(faltaNoRoteiro(soCorte), ['expedição', 'logística']);
  assert.deepEqual(faltaNoRoteiro({ operacoes: op(1, 7) }), ['logística']);
  assert.deepEqual(faltaNoRoteiro(completo), []);
});

test('telha simples não leva isolante, cola nem forro, mesmo que o cadastro do Nomus traga', () => {
  const m = (descricao: string) => ({ codigo: descricao, descricao, unidade: 'M2', porUnidade: 1 });
  const cadastro = ['EPS 30MM  TR40 LISO RETO PARA FORRO CHAPA', 'COLA PARA TELHA', 'FORRO CHAPA NATURAL TR40', 'BOBINA GALVALUME NATURAL'].map(m);
  assert.deepEqual(materiaisDoProdutoNaOrdem('TELHA SIMPLES AMADEIRADO TR25 - 1020mm', cadastro).map((x) => x.descricao), ['BOBINA AMADEIRADA']);
  assert.deepEqual(materiaisDoProdutoNaOrdem('TELHA SIMPLES TR25 - 1020mm', cadastro).map((x) => x.descricao), ['BOBINA GALVALUME NATURAL']);
  assert.equal(materiaisDoProdutoNaOrdem('TELHA SANDUICHE TR40 - 980mm', cadastro).length, 4);
  assert.equal(materiaisDoProdutoNaOrdem('TELHA FORRO METÁLICO (BRANCO) TR40', cadastro).length, 4);
});

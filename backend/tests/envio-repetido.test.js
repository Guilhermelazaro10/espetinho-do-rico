const request = require('supertest');

/*
 * Dois toques no botão, ou reenvio depois de a resposta se perder no wifi: o
 * aparelho manda a mesma `chaveEnvio`, e o servidor grava UMA vez só.
 * O mock abaixo guarda o que foi criado, como o banco faria.
 */
jest.mock('../src/lib/prisma', () => {
  const guardar = () => {
    const linhas = [];
    return {
      linhas,
      create: jest.fn(async ({ data }) => {
        await new Promise((r) => setTimeout(r, 5)); // dá chance de intercalar
        const linha = { id: linhas.length + 1, itens: [], ...data };
        linhas.push(linha);
        return linha;
      }),
      findUnique: jest.fn(async ({ where }) =>
        linhas.find((l) => (where.chaveEnvio ? l.chaveEnvio === where.chaveEnvio : l.id === where.id)) ?? null
      ),
      findMany: jest.fn(async () => linhas.filter((l) => l.liquidado === false)),
      count: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
  };
  return {
    usuario: { findUnique: jest.fn().mockResolvedValue({ ativo: true }) },
    mesa: {
      findUnique: jest.fn().mockResolvedValue({ id: 1, numero: 1, status: 'OCUPADA', taxaAtiva: false }),
      update: jest.fn().mockResolvedValue({}),
    },
    produto: { findMany: jest.fn().mockResolvedValue([{ id: 1, preco: 1200 }]) },
    pedido: guardar(),
    pagamento: guardar(),
    movimentoCaixa: guardar(),
    caixa: { findFirst: jest.fn().mockResolvedValue({ id: 1, status: 'aberto' }) },
    auditoria: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(),
  };
});
jest.mock('../src/services/printerService', () => ({ dispararImpressao: jest.fn() }));

const prisma = require('../src/lib/prisma');
const printerService = require('../src/services/printerService');
const app = require('../src/app');
const { tokenDe } = require('./helpers/token');

const gerente = tokenDe('GERENTE');
const itens = [{ produtoId: 1, quantidade: 1 }];
const chaveEnvio = 'a1b2c3d4-0000-4000-8000-000000000001';
const post = (rota, corpo) =>
  request(app).post(`/api${rota}`).set('Authorization', `Bearer ${gerente}`).send(corpo);

beforeEach(() => {
  jest.clearAllMocks();
  for (const t of ['pedido', 'pagamento', 'movimentoCaixa']) prisma[t].linhas.length = 0;
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

it('pedido de mesa: dois envios ao mesmo tempo viram um pedido e uma comanda', async () => {
  const corpo = { mesaId: 1, itens, chaveEnvio };
  const [a, b] = await Promise.all([post('/pedidos', corpo), post('/pedidos', corpo)]);
  expect(prisma.pedido.create).toHaveBeenCalledTimes(1);
  expect(printerService.dispararImpressao).toHaveBeenCalledTimes(1);
  expect(a.body.id).toBe(b.body.id);
  expect([a.body.repetido, b.body.repetido].filter(Boolean)).toHaveLength(1);
});

it('venda rápida repetida não entra duas vezes no caixa', async () => {
  const corpo = { itens, formaPagamento: 'dinheiro', valorRecebido: 2000, chaveEnvio };
  await post('/pedidos/venda-rapida', corpo);
  const b = await post('/pedidos/venda-rapida', corpo);
  expect(prisma.pagamento.create).toHaveBeenCalledTimes(1);
  expect(b.body).toMatchObject({ id: 1, troco: 800, repetido: true });
});

it('pagamento de mesa repetido lança um só', async () => {
  prisma.pedido.findMany.mockResolvedValue([{ id: 7, total: 10000 }]);
  const corpo = { forma: 'pix', valor: 2500, chaveEnvio };
  const respostas = await Promise.all([post('/mesas/1/pagamentos', corpo), post('/mesas/1/pagamentos', corpo)]);
  expect(prisma.pagamento.create).toHaveBeenCalledTimes(1);
  for (const r of respostas) {
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ valorAplicado: 2500, saldoDevedor: 7500, liberada: false });
  }
});

it('dois pagamentos iguais de pessoas diferentes (chaves diferentes) contam os dois', async () => {
  prisma.pedido.findMany.mockResolvedValue([{ id: 7, total: 10000 }]);
  await post('/mesas/1/pagamentos', { forma: 'pix', valor: 2500, chaveEnvio });
  await post('/mesas/1/pagamentos', { forma: 'pix', valor: 2500, chaveEnvio: `${chaveEnvio}-b` });
  expect(prisma.pagamento.create).toHaveBeenCalledTimes(2);
});

it('a mesma chave com outro valor ou outra mesa é recusada, nunca engolida', async () => {
  prisma.pedido.findMany.mockResolvedValue([{ id: 7, total: 10000 }]);
  await post('/mesas/1/pagamentos', { forma: 'pix', valor: 2500, chaveEnvio });
  const res = await post('/mesas/1/pagamentos', { forma: 'dinheiro', valor: 2500, chaveEnvio });
  expect(res.status).toBe(409);
});

it('sangria repetida registra uma vez', async () => {
  const corpo = { tipo: 'sangria', valor: 5000, motivo: 'gelo', chaveEnvio };
  await Promise.all([post('/caixa/movimento', corpo), post('/caixa/movimento', corpo)]);
  expect(prisma.movimentoCaixa.create).toHaveBeenCalledTimes(1);
});

it('chave malformada: 400; sem chave (app antigo) continua funcionando', async () => {
  expect((await post('/pedidos', { mesaId: 1, itens, chaveEnvio: { x: 1 } })).status).toBe(400);
  expect((await post('/pedidos', { mesaId: 1, itens })).status).toBe(201);
});

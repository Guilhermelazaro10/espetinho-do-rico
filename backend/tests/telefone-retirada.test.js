const request = require('supertest');

jest.mock('../src/lib/prisma', () => ({
  produto: { findMany: jest.fn() },
  pedido: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn() },
  auditoria: { create: jest.fn() },
  $transaction: jest.fn(),
}));
jest.mock('../src/services/configService', () => ({ deliveryAtivo: jest.fn().mockResolvedValue(true) }));
jest.mock('../src/services/avisosService', () => ({ avisarPedidoOnline: jest.fn() }));

const prisma = require('../src/lib/prisma');
const app = require('../src/app');
const pedidosService = require('../src/services/pedidosService');
const { montarLinhasCupom } = require('../src/services/printerService');
const { _resetar } = require('../src/middlewares/limitePublico');

/*
 * O cliente digitava o telefone na retirada e o servidor jogava fora: 245
 * pedidos online sem contato, e a loja sem ter como avisar que faltou um item.
 */
const corpo = { tipo: 'BALCAO', clienteNome: 'Ana', itens: [{ produtoId: 1, quantidade: 1 }] };

beforeEach(() => {
  jest.clearAllMocks();
  _resetar();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
  prisma.produto.findMany.mockResolvedValue([{ id: 1, preco: 1000, ativo: true }]);
  prisma.pedido.create.mockImplementation(({ data }) => Promise.resolve({ id: 42, ...data, itens: [] }));
});

describe('telefone na retirada', () => {
  it('grava o telefone que o cliente digitou', async () => {
    const res = await request(app).post('/api/publico/pedidos').send({ ...corpo, clienteTelefone: ' (88) 90000-0000 ' });
    expect(res.status).toBe(201);
    expect(prisma.pedido.create.mock.calls[0][0].data.clienteTelefone).toBe('(88) 90000-0000');
  });

  it('continua opcional: sem telefone o pedido entra', async () => {
    const res = await request(app).post('/api/publico/pedidos').send(corpo);
    expect(res.status).toBe(201);
    expect(prisma.pedido.create.mock.calls[0][0].data.clienteTelefone ?? null).toBeNull();
  });

  it('sai na comanda da retirada', () => {
    const linhas = montarLinhasCupom({
      id: 1, tipo: 'BALCAO', clienteNome: 'Ana', clienteTelefone: '88900000000', total: 1000, criadoEm: new Date(), itens: [],
    });
    expect(linhas.join('\n')).toContain('Fone: 88900000000');
  });

  it('retirada mais recente não esconde o endereço de uma entrega antiga', async () => {
    prisma.pedido.findMany.mockResolvedValue([
      { clienteNome: 'Ana Maria', clienteEndereco: null, clienteTelefone: '88900000000' },
      { clienteNome: 'Ana', clienteEndereco: 'Rua do Exemplo, 10', clienteTelefone: '(88) 90000-0000' },
    ]);
    expect(await pedidosService.clientePorTelefone('88900000000')).toEqual({
      clienteNome: 'Ana Maria', clienteEndereco: 'Rua do Exemplo, 10',
    });
  });
});

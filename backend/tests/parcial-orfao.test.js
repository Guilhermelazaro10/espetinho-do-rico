const request = require('supertest');

jest.mock('../src/lib/prisma', () => ({
  usuario: { findUnique: jest.fn().mockResolvedValue({ ativo: true }) },
  mesa: { findUnique: jest.fn(), update: jest.fn() },
  produto: { findMany: jest.fn() },
  pedido: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
  itemPedido: { delete: jest.fn(), findMany: jest.fn() },
  pagamento: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
  auditoria: { create: jest.fn() },
  $transaction: jest.fn(),
}));
jest.mock('../src/services/printerService', () => ({ dispararImpressao: jest.fn() }));

const prisma = require('../src/lib/prisma');
const app = require('../src/app');
const { tokenDe } = require('./helpers/token');

/*
 * Mesa com parcial lançado cuja última comanda é cancelada (ou esvaziada): a
 * mesa voltava a LIVRE com o parcial pendurado, e o PRÓXIMO cliente sentava
 * com a conta já abatida pelo dinheiro do anterior.
 */
const gerente = tokenDe('GERENTE');
const comanda = {
  id: 5, tipo: 'MESA', status: 'aberto', mesaId: 1, taxaEntrega: 0, total: 5000, pagoAntecipado: false,
  itens: [{ id: 10, quantidade: 1, precoUnitario: 5000, produto: { nome: 'Picanha' } }],
};

beforeEach(() => {
  jest.clearAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
  prisma.auditoria.create.mockResolvedValue({});
  prisma.pedido.findUnique.mockResolvedValue(comanda);
  prisma.pedido.updateMany.mockResolvedValue({ count: 1 });
  prisma.pedido.count.mockResolvedValue(0); // era a última comanda da mesa
  prisma.itemPedido.findMany.mockResolvedValue([]);
  prisma.pagamento.findMany.mockResolvedValue([
    { id: 1, mesaId: 1, forma: 'pix', valor: 2000, liquidado: false },
    { id: 2, mesaId: 1, forma: 'dinheiro', valor: 500, liquidado: false },
    { id: 3, mesaId: 1, forma: 'pix', valor: 300, liquidado: false },
  ]);
  prisma.pagamento.updateMany.mockResolvedValue({ count: 3 });
});

const cancelar = () =>
  request(app).post('/api/pedidos/5/cancelar').set('Authorization', `Bearer ${gerente}`)
    .send({ motivo: 'cliente desistiu' });
const esvaziar = () =>
  request(app).delete('/api/pedidos/5/itens/10').set('Authorization', `Bearer ${gerente}`);

describe.each([['cancelar a última comanda', cancelar], ['remover o último item', esvaziar]])(
  '%s com parcial pago',
  (_, acao) => {
    it('devolve o parcial (estorno negativo por forma) e liquida', async () => {
      const res = await acao();
      expect(res.status).toBe(200);
      const lancados = prisma.pagamento.create.mock.calls.map((c) => c[0].data);
      expect(lancados).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ mesaId: 1, forma: 'pix', valor: -2300, liquidado: true }),
          expect.objectContaining({ mesaId: 1, forma: 'dinheiro', valor: -500, liquidado: true }),
        ])
      );
      expect(prisma.pagamento.updateMany).toHaveBeenCalledWith({
        where: { mesaId: 1, liquidado: false },
        data: { liquidado: true },
      });
      // a tela precisa dizer ao gerente quanto devolver
      expect(res.body.estornoParciais).toEqual(
        expect.arrayContaining([{ forma: 'pix', valor: 2300 }, { forma: 'dinheiro', valor: 500 }])
      );
    });

    it('registra a devolução na auditoria', async () => {
      await acao();
      const acoes = prisma.auditoria.create.mock.calls.map((c) => c[0].data.acao);
      expect(acoes).toContain('estorno_parcial');
    });

    it('com outra comanda aberta o parcial continua valendo', async () => {
      prisma.pedido.count.mockResolvedValue(1);
      const res = await acao();
      expect(res.status).toBe(200);
      expect(prisma.pagamento.create).not.toHaveBeenCalled();
      expect(prisma.pagamento.updateMany).not.toHaveBeenCalled();
    });
  }
);

describe('parcial antigo esquecido numa mesa vazia', () => {
  const pedir = () =>
    request(app).post('/api/pedidos').set('Authorization', `Bearer ${gerente}`)
      .send({ mesaId: 1, itens: [{ produtoId: 1, quantidade: 1 }] });

  beforeEach(() => {
    prisma.mesa.findUnique.mockResolvedValue({ id: 1, numero: 1, status: 'LIVRE' });
    prisma.produto.findMany.mockResolvedValue([{ id: 1, preco: 700 }]);
    prisma.pedido.create.mockResolvedValue({ id: 9, itens: [] });
  });

  it('o primeiro pedido do novo cliente não herda o parcial', async () => {
    expect((await pedir()).status).toBe(201);
    expect(prisma.pagamento.updateMany).toHaveBeenCalledWith({
      where: { mesaId: 1, liquidado: false },
      data: { liquidado: true },
    });
  });

  it('segundo pedido da MESMA conta não mexe no parcial', async () => {
    prisma.pedido.count.mockResolvedValue(1);
    expect((await pedir()).status).toBe(201);
    expect(prisma.pagamento.updateMany).not.toHaveBeenCalled();
  });
});

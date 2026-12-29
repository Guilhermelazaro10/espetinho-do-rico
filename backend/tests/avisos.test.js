const request = require('supertest');

jest.mock('../src/lib/prisma', () => ({
  configuracao: { findUnique: jest.fn(), create: jest.fn() },
  inscricaoAviso: { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
  usuario: { findUnique: jest.fn() },
  produto: { findMany: jest.fn() },
  pedido: { create: jest.fn(), findUnique: jest.fn() },
  auditoria: { create: jest.fn() },
  $transaction: jest.fn(),
}));
jest.mock('web-push', () => ({
  generateVAPIDKeys: jest.fn(() => ({ publicKey: 'PUB', privateKey: 'PRIV' })),
  sendNotification: jest.fn(),
}));
jest.mock('../src/services/configService', () => ({ deliveryAtivo: jest.fn().mockResolvedValue(true) }));
jest.mock('../src/services/printerService', () => ({ dispararImpressao: jest.fn() }));

const webpush = require('web-push');
const prisma = require('../src/lib/prisma');
const app = require('../src/app');
const avisos = require('../src/services/avisosService');
const { gerarToken, _limparCacheUsuarios } = require('../src/middlewares/auth');
const { _resetar } = require('../src/middlewares/limitePublico');

const gerente = { id: 1, nome: 'Gerente', papel: 'GERENTE' };
const garcom = { id: 2, nome: 'Garçom', papel: 'GARCOM' };
const com = (u) => ({ Authorization: `Bearer ${gerarToken(u)}` });
const keys = { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') };
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const inscricao = { id: 7, usuarioId: 1, endpoint, ...keys };
const espera = () => new Promise((r) => setImmediate(() => setImmediate(r)));

beforeEach(() => {
  jest.clearAllMocks();
  _resetar();
  _limparCacheUsuarios();
  avisos._limparCache();
  prisma.usuario.findUnique.mockResolvedValue({ ativo: true });
  prisma.configuracao.findUnique.mockResolvedValue({ valor: '{"publicKey":"PUB","privateKey":"PRIV"}' });
  prisma.inscricaoAviso.upsert.mockResolvedValue({ id: 7 });
  prisma.inscricaoAviso.deleteMany.mockResolvedValue({ count: 1 });
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
  prisma.produto.findMany.mockResolvedValue([{ id: 1, preco: 1000, ativo: true }]);
  prisma.pedido.create.mockImplementation(({ data }) =>
    Promise.resolve({ id: 42, ...data, itens: [{ quantidade: 2, produto: { nome: 'Carne' } }] })
  );
  webpush.sendNotification.mockResolvedValue({ statusCode: 201 });
});

describe('quem pode ligar', () => {
  it('garçom não acessa nenhuma rota de avisos', async () => {
    const r = await Promise.all([
      request(app).get('/api/avisos').set(com(garcom)),
      request(app).post('/api/avisos').set(com(garcom)).send({ endpoint, keys }),
      request(app).post('/api/avisos/7/teste').set(com(garcom)),
      request(app).delete('/api/avisos/7').set(com(garcom)),
      request(app).get('/api/avisos'),
    ]);
    expect(r.map((x) => x.status)).toEqual([403, 403, 403, 403, 401]);
    expect(prisma.inscricaoAviso.upsert).not.toHaveBeenCalled();
  });

  it('gerente liga no próprio aparelho', async () => {
    const res = await request(app).post('/api/avisos').set(com(gerente)).send({ endpoint, keys });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 7 });
    expect(prisma.inscricaoAviso.upsert.mock.calls[0][0].create).toEqual({ endpoint, ...keys, usuarioId: 1 });
  });

  it('a situação não devolve a chave privada nem o endereço dos aparelhos', async () => {
    prisma.inscricaoAviso.findMany.mockResolvedValue([{ id: 7, criadoEm: new Date(0), usuario: { nome: 'Gerente' } }]);
    const res = await request(app).get('/api/avisos').set(com(gerente));
    expect(res.body.chavePublica).toBe('PUB');
    expect(res.text).not.toContain('PRIV');
    expect(prisma.inscricaoAviso.findMany.mock.calls[0][0].select.endpoint).toBeUndefined();
  });
});

describe('endereço do aviso', () => {
  it.each([
    'http://fcm.googleapis.com/x',
    'https://127.0.0.1/x',
    'https://169.254.169.254/latest/meta-data',
    'https://fcm.googleapis.com.exemplo.com/x',
    'https://exemplo.com/push.apple.com',
    'https://fcm.googleapis.com:8443/x',
    'https://malpush.apple.com.br/x',
    'nada',
  ])('recusa %s', async (ruim) => {
    const res = await request(app).post('/api/avisos').set(com(gerente)).send({ endpoint: ruim, keys });
    expect(res.status).toBe(400);
    expect(prisma.inscricaoAviso.upsert).not.toHaveBeenCalled();
  });

  it.each(['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'])(
    'aceita %s', async (bom) => {
      const res = await request(app).post('/api/avisos').set(com(gerente)).send({ endpoint: bom, keys });
      expect(res.status).toBe(201);
    });
});

describe('pedido online', () => {
  const corpo = { tipo: 'BALCAO', clienteNome: 'Ana Sigilosa', clienteTelefone: '88900000000', itens: [{ produtoId: 1, quantidade: 2 }] };

  it('avisa só gerente ativo, sem dado pessoal do cliente', async () => {
    prisma.inscricaoAviso.findMany.mockResolvedValue([inscricao]);
    const res = await request(app).post('/api/publico/pedidos').send(corpo);
    await espera();
    expect(res.status).toBe(201);
    expect(prisma.inscricaoAviso.findMany.mock.calls[0][0].where).toEqual({ usuario: { ativo: true, papel: 'GERENTE' } });
    expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
    const texto = webpush.sendNotification.mock.calls[0][1];
    expect(JSON.parse(texto)).toMatchObject({ titulo: 'Pedido online #42', texto: 'Retirada · R$ 20,00 · 2x Carne', url: '/#/delivery' });
    expect(texto).not.toMatch(/Ana|889/);
  });

  it('serviço de avisos fora do ar não derruba nem segura o pedido', async () => {
    prisma.inscricaoAviso.findMany.mockResolvedValue([inscricao]);
    webpush.sendNotification.mockReturnValue(new Promise(() => {}));
    expect((await request(app).post('/api/publico/pedidos').send(corpo)).status).toBe(201);
    prisma.inscricaoAviso.findMany.mockRejectedValue(new Error('banco'));
    expect((await request(app).post('/api/publico/pedidos').send(corpo)).status).toBe(201);
  });

  it('aparelho que não existe mais sai da lista; erro passageiro mantém', async () => {
    prisma.inscricaoAviso.findMany.mockResolvedValue([inscricao]);
    webpush.sendNotification.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 500 }));
    await avisos.avisarPedidoOnline({ id: 1, total: 100, tipo: 'BALCAO', itens: [] });
    expect(prisma.inscricaoAviso.deleteMany).not.toHaveBeenCalled();
    webpush.sendNotification.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 410 }));
    await avisos.avisarPedidoOnline({ id: 1, total: 100, tipo: 'BALCAO', itens: [] });
    expect(prisma.inscricaoAviso.deleteMany).toHaveBeenCalledWith({ where: { id: 7 } });
  });
});

it('a chave é criada uma vez e reaproveitada mesmo com dois pedidos juntos', async () => {
  prisma.configuracao.findUnique.mockResolvedValueOnce(null).mockResolvedValue({ valor: '{"publicKey":"OUTRA","privateKey":"X"}' });
  prisma.configuracao.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
  prisma.inscricaoAviso.findMany.mockResolvedValue([]);
  expect((await avisos.situacao()).chavePublica).toBe('OUTRA');
});

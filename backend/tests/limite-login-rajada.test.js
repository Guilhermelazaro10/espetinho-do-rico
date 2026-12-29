const request = require('supertest');

jest.mock('../src/lib/prisma', () => ({
  usuario: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  auditoria: { create: jest.fn() },
}));

const prisma = require('../src/lib/prisma');
const app = require('../src/app');
const { gerarHashPin } = require('../src/lib/pin');
const limiteLogin = require('../src/middlewares/limiteLogin');
const { tokenDe } = require('./helpers/token');

const garcom = tokenDe('GARCOM');
let equipe;

beforeAll(async () => {
  equipe = [
    { id: 1, nome: 'Zé', papel: 'GARCOM', ativo: true, pinHash: await gerarHashPin('1234') },
    { id: 2, nome: 'Rico', papel: 'GERENTE', ativo: true, pinHash: await gerarHashPin('987654') },
  ];
});
beforeEach(() => {
  jest.clearAllMocks();
  limiteLogin._resetar();
  require('../src/services/usuariosService')._resetarLimite?.();
  prisma.auditoria.create.mockResolvedValue({});
  prisma.usuario.update.mockResolvedValue({});
  prisma.usuario.findMany.mockImplementation(async ({ where } = {}) =>
    equipe.filter((u) => u.id !== where?.id?.not)
  );
  prisma.usuario.findUnique.mockImplementation(async () => equipe[0]);
});
const entrar = (pin) => request(app).post('/api/auth/login').send({ pin });

describe('limite de login', () => {
  it('rajada simultânea: só 5 PINs chegam a ser testados', async () => {
    const res = await Promise.all(Array.from({ length: 20 }, (_, i) => entrar(String(100000 + i))));
    expect(res.filter((r) => r.status === 401).length).toBeLessThanOrEqual(limiteLogin.MAX_FALHAS);
    expect(res.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(15);
  }, 30_000);

  it('alternar erros com o próprio PIN não dá tentativas infinitas', async () => {
    let testados = 0;
    for (let volta = 0; volta < 12; volta++) {
      for (let i = 0; i < 4; i++) {
        if ((await entrar(String(200000 + volta * 4 + i))).status === 401) testados += 1;
      }
      await entrar('1234');
    }
    expect(testados).toBeLessThanOrEqual(30);
  }, 60_000);

  it('erro de digitação não atrapalha: errou 4, acertou, errou 4, acertou', async () => {
    for (let volta = 0; volta < 2; volta++) {
      for (let i = 0; i < 4; i++) expect((await entrar('0000')).status).toBe(401);
      expect((await entrar('1234')).status).toBe(200);
    }
  }, 30_000);

  it('PIN malformado não prende a vaga', async () => {
    for (let i = 0; i < 10; i++) expect((await entrar('12')).status).toBe(400);
    expect((await entrar('1234')).status).toBe(200);
  }, 30_000);
});

describe('trocar PIN não serve para descobrir o PIN do gerente', () => {
  const trocar = (pinNovo, pinAtual = '1234') =>
    request(app).post('/api/perfil/trocar-pin').set('Authorization', `Bearer ${garcom}`)
      .send({ pinAtual, pinNovo });

  it('garçom não testa PIN de 6 dígitos: resposta igual para o certo e o errado', async () => {
    const certo = await trocar('987654');
    const errado = await trocar('111111');
    expect(certo.status).toBe(400);
    expect(certo.status).toBe(errado.status);
    expect(certo.body).toEqual(errado.body);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('gerente antigo com PIN curto: colisões seguidas bloqueiam e vão para a auditoria', async () => {
    const curto = { ...equipe[1], pinHash: await gerarHashPin('4321') };
    prisma.usuario.findMany.mockResolvedValue([curto]);
    const res = [];
    for (let i = 0; i < 6; i++) res.push(await trocar('4321'));
    expect(res[0].status).toBe(400);
    expect(res[0].body.erro).not.toMatch(/em uso|outro funcion/i);
    expect(res[5].status).toBe(429);
    expect(prisma.auditoria.create.mock.calls[0][0].data.acao).toBe('troca_pin_recusada');
  }, 30_000);

  it('trocas seguidas também são limitadas (cada uma testa um PIN)', async () => {
    const res = [];
    for (let i = 0; i < 6; i++) res.push(await trocar(String(5000 + i)));
    expect(res[0].status).toBe(200);
    expect(res[5].status).toBe(429);
  }, 30_000);
});

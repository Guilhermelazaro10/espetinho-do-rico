const { STATUS_PEDIDO_EM_ABERTO } = require('../constantes');
const { criarMutex } = require('../lib/mutex');

/*
 * Tudo que lê a conta e depois grava (lançar, pagar, remover, cancelar,
 * transferir) passa por esta fila única. Sem ela, dois toques simultâneos leem
 * o mesmo total e o segundo grava por cima do primeiro.
 */
const exclusivo = criarMutex();
const naFilaDaConta =
  (fn) =>
  (...args) =>
    exclusivo(() => fn(...args));

const comandasAbertas = (tx, mesaId) =>
  tx.pedido.count({ where: { mesaId, status: { in: STATUS_PEDIDO_EM_ABERTO } } });

const liquidarParciais = (tx, mesaId) =>
  tx.pagamento.updateMany({ where: { mesaId, liquidado: false }, data: { liquidado: true } });

/**
 * A última comanda da mesa foi cancelada: o parcial já pago precisa voltar
 * para o cliente. Lança o estorno NEGATIVO por forma (o histórico do turno não
 * é reescrito) e liquida, para o próximo cliente não herdar o crédito.
 * Devolve [{ forma, valor }] — quanto o gerente tem de devolver.
 */
async function estornarParciais(tx, mesaId) {
  const parciais = await tx.pagamento.findMany({ where: { mesaId, liquidado: false } });
  if (parciais.length === 0) return [];
  const porForma = new Map();
  for (const p of parciais) porForma.set(p.forma, (porForma.get(p.forma) ?? 0) + p.valor);

  const estornos = [...porForma].map(([forma, valor]) => ({ forma, valor }));
  for (const { forma, valor } of estornos) {
    await tx.pagamento.create({ data: { mesaId, forma, valor: -valor, liquidado: true } });
  }
  await liquidarParciais(tx, mesaId);
  return estornos;
}

/**
 * Conta nova começando na mesa: parcial que ficou para trás (de antes desta
 * correção) não pode abater a conta de quem acabou de sentar. O dinheiro
 * continua no caixa do dia em que entrou.
 */
async function descartarParciaisAntigos(tx, mesaId) {
  if ((await comandasAbertas(tx, mesaId)) > 0) return 0;
  const { count } = (await liquidarParciais(tx, mesaId)) ?? {};
  return count ?? 0;
}

function textoEstorno(estornos) {
  return estornos.map((e) => `${e.forma} R$ ${(e.valor / 100).toFixed(2)}`).join(', ');
}

module.exports = {
  naFilaDaConta,
  comandasAbertas,
  estornarParciais,
  descartarParciaisAntigos,
  textoEstorno,
};

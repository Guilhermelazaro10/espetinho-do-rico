const AppError = require('../errors/AppError');

/*
 * Chave de envio: o aparelho gera uma por "intenção" (este pedido, este
 * pagamento) e a repete se precisar mandar de novo. Dois toques no botão ou
 * uma resposta perdida no wifi não viram dois lançamentos.
 * App antigo não manda a chave: aí vale o comportamento de sempre.
 */
function lerChaveEnvio(valor) {
  if (valor == null) return null;
  if (typeof valor !== 'string' || !/^[\w-]{8,64}$/.test(valor)) {
    throw new AppError('chaveEnvio inválida');
  }
  return valor;
}

function erroChaveReutilizada() {
  return new AppError('Este envio já foi usado em outro lançamento — confira antes de repetir', 409);
}

module.exports = { lerChaveEnvio, erroChaveReutilizada };

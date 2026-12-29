/*
 * Trava de envio: um toque = um lançamento.
 *
 * - iniciar(conteudo) devolve a chave do envio, ou null se já há um em curso.
 *   É síncrono: o segundo toque é barrado antes de o React redesenhar o botão.
 * - Se o envio falhar e o MESMO conteúdo for mandado de novo, a chave se repete
 *   e o servidor reconhece (a resposta pode ter se perdido no wifi, com o
 *   pedido já gravado). Conteúdo diferente ganha chave nova.
 * - concluir() encerra a intenção: o próximo envio igual é outro de verdade.
 */
export function novaChaveEnvio() {
  // randomUUID só existe em HTTPS; na rede local da loja o app abre por HTTP
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

export function criarEnvio() {
  let ocupado = false;
  let conteudoAtual = null;
  let chave = null;
  return {
    iniciar(conteudo) {
      if (ocupado) return null;
      ocupado = true;
      const texto = JSON.stringify(conteudo ?? null);
      if (!chave || texto !== conteudoAtual) {
        chave = novaChaveEnvio();
        conteudoAtual = texto;
      }
      return chave;
    },
    concluir() {
      chave = null;
      conteudoAtual = null;
    },
    liberar() {
      ocupado = false;
    },
  };
}

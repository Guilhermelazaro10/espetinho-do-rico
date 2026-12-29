import { novaChaveEnvio } from './envio';

/*
 * Fila offline de pedidos do garçom.
 * Pedido que falha por falta de rede entra aqui e é reenviado
 * automaticamente quando a conexão volta (evento online + varredura).
 *
 * Um pedido só sai da fila de dois jeitos: o servidor confirmou, ou o garçom
 * mandou descartar. Recusado pelo servidor fica guardado, com o motivo.
 */
const CHAVE = 'pdv.fila-pedidos';

export function listarFila() {
  try {
    const fila = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(fila) ? fila : [];
  } catch {
    return [];
  }
}

function gravar(fila) {
  localStorage.setItem(CHAVE, JSON.stringify(fila));
}

// A chave do item é a chaveEnvio: se a 1ª tentativa chegou ao servidor e só a
// resposta se perdeu, o reenvio não vira um segundo pedido.
export function adicionarNaFila({ chaveEnvio, ...pedido }) {
  const item = {
    ...pedido,
    chave: chaveEnvio ?? novaChaveEnvio(),
    criadoEm: new Date().toISOString(),
  };
  gravar([...listarFila(), item]);
  return item;
}

export function removerDaFila(chave) {
  gravar(listarFila().filter((p) => p.chave !== chave));
}

// Garçom pediu para tentar de novo um pedido recusado
export function reativarNaFila(chave) {
  gravar(listarFila().map((p) => (p.chave === chave ? { ...p, recusado: undefined } : p)));
}

function marcarRecusado(chave, motivo) {
  gravar(listarFila().map((p) => (p.chave === chave ? { ...p, recusado: motivo } : p)));
}

// O servidor analisou ESTE pedido e disse não. Sem rede, sessão vencida,
// servidor caído ou sobrecarregado não são culpa do pedido: ele espera.
function recusouOPedido(erro) {
  if (erro.offline || !erro.status) return false;
  return erro.status >= 400 && erro.status < 500 && ![401, 408, 429].includes(erro.status);
}

let emCurso = null;

/**
 * Reenvia os pedidos da fila usando a função `enviar`. Só uma sincronização
 * por vez: rede voltando, relógio e toque no botão pegam carona na mesma.
 */
export function sincronizarFila(enviar) {
  emCurso ??= sincronizar(enviar).finally(() => {
    emCurso = null;
  });
  return emCurso;
}

async function sincronizar(enviar) {
  const resultado = { enviados: 0, recusados: 0, restantes: 0 };
  for (const pendente of listarFila()) {
    if (pendente.recusado) continue; // espera a decisão do garçom
    try {
      await enviar({ mesaId: pendente.mesaId, itens: pendente.itens, chaveEnvio: pendente.chave });
      removerDaFila(pendente.chave);
      resultado.enviados += 1;
    } catch (erro) {
      if (!recusouOPedido(erro)) break; // tenta tudo de novo mais tarde
      marcarRecusado(pendente.chave, erro.message);
      resultado.recusados += 1;
    }
  }
  resultado.restantes = listarFila().length;
  return resultado;
}

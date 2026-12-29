const AppError = require('../errors/AppError');

/*
 * Limite de tentativas por chave (IP, usuário), em memória.
 *
 * - entrar() RESERVA a vaga antes de conferir o PIN. Contar só depois do erro
 *   deixava uma rajada simultânea passar inteira pela checagem.
 * - acertar zera os erros seguidos, mas não os da última hora: senão bastava
 *   errar 4, entrar com o próprio PIN e recomeçar, sem fim.
 */
function criarLimite({ maxSeguidas, janelaMs, bloqueioBaseMs, bloqueioMaxMs, maxPorHora }) {
  const HORA_MS = 60 * 60 * 1000;
  const registros = new Map(); // chave -> { falhas, ultimaEm, bloqueadoAte, recentes, emVoo }
  let ultimaLimpeza = 0;

  function limpar(agora) {
    if (agora - ultimaLimpeza < janelaMs) return;
    ultimaLimpeza = agora;
    for (const [k, r] of registros) {
      if (!r.emVoo && agora - r.ultimaEm > HORA_MS && agora >= r.bloqueadoAte) registros.delete(k);
    }
  }

  function erroBloqueio(ate, agora) {
    const seg = Math.max(1, Math.ceil((ate - agora) / 1000));
    return new AppError(`Muitas tentativas. Aguarde ${seg}s e tente novamente.`, 429);
  }

  function entrar(chave) {
    const agora = Date.now();
    limpar(agora);
    let r = registros.get(chave);
    if (!r) {
      r = { falhas: 0, ultimaEm: agora, bloqueadoAte: 0, recentes: [], emVoo: 0 };
      registros.set(chave, r);
    }
    if (agora < r.bloqueadoAte) throw erroBloqueio(r.bloqueadoAte, agora);
    if (agora - r.ultimaEm > janelaMs) r.falhas = 0;
    r.recentes = r.recentes.filter((t) => agora - t < HORA_MS);
    if (r.recentes.length + r.emVoo >= maxPorHora) {
      throw erroBloqueio((r.recentes[0] ?? agora) + HORA_MS, agora);
    }
    // Passado um bloqueio, uma tentativa por vez
    if (r.emVoo >= Math.max(1, maxSeguidas - r.falhas)) throw erroBloqueio(agora + 1000, agora);
    r.emVoo += 1;
  }

  // Sempre chamado depois de entrar(), com ou sem erro
  function sair(chave) {
    const r = registros.get(chave);
    if (r && r.emVoo > 0) r.emVoo -= 1;
  }

  function falhou(chave) {
    const agora = Date.now();
    const r = registros.get(chave);
    if (!r) return;
    r.falhas += 1;
    r.ultimaEm = agora;
    r.recentes.push(agora);
    if (r.falhas >= maxSeguidas) {
      r.bloqueadoAte =
        agora + Math.min(bloqueioBaseMs * 2 ** (r.falhas - maxSeguidas), bloqueioMaxMs);
    }
  }

  function ok(chave) {
    const r = registros.get(chave);
    if (r) Object.assign(r, { falhas: 0, bloqueadoAte: 0 });
  }

  return { entrar, sair, falhou, ok, resetar: () => registros.clear(), erroBloqueio };
}

module.exports = { criarLimite };

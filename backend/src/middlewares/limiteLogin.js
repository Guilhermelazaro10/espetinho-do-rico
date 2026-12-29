const { ipDoCliente } = require('../lib/rede');
const { criarLimite } = require('../lib/limiteTentativas');

/*
 * Limite de tentativas de login por IP (anti força-bruta de PIN), em memória.
 * Sem dependência externa. Após MAX falhas, bloqueia com backoff crescente.
 * Sucesso zera os erros seguidos, mas não o teto por hora.
 */
const MAX_FALHAS = 5;
const JANELA_MS = 15 * 60 * 1000; // falhas expiram após 15 min de inatividade
const BLOQUEIO_BASE_MS = 30 * 1000; // 30s no 1º bloqueio, dobrando
const BLOQUEIO_MAX_MS = 15 * 60 * 1000;

// Limite GLOBAL (todos os IPs somados): o bloqueio por IP não segura um ataque
// distribuído, em que cada IP erra poucas vezes. Passou de MAX_FALHAS_GLOBAL
// falhas no último minuto, só IPs conhecidos tentam login por BLOQUEIO_GLOBAL_MS.
const MAX_FALHAS_GLOBAL = 30;
const JANELA_GLOBAL_MS = 60 * 1000;
const BLOQUEIO_GLOBAL_MS = 60 * 1000;

// IPs com login certo recente. Sem isso o bloqueio global trancava a equipe
// inteira: bastava ao atacante errar 31 PINs por minuto. Com a lista, o
// aparelho/Wi-Fi da loja segue entrando (ainda sob o limite por IP).
const VALIDADE_CONHECIDO_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CONHECIDOS = 500;

const MAX_POR_HORA = 30; // por IP, acertando ou não no meio
const porIp = criarLimite({
  maxSeguidas: MAX_FALHAS,
  janelaMs: JANELA_MS,
  bloqueioBaseMs: BLOQUEIO_BASE_MS,
  bloqueioMaxMs: BLOQUEIO_MAX_MS,
  maxPorHora: MAX_POR_HORA,
});
let emVooGlobal = 0; // tentativas de IP desconhecido ainda sendo conferidas
let falhasGlobais = []; // instantes das falhas no último minuto (no máx. ~31)
let bloqueioGlobalAte = 0;
const conhecidos = new Map(); // ip -> último login certo (ordem = mais antigo primeiro)

function ipConhecido(ip, agora) {
  const em = conhecidos.get(ip);
  return em != null && agora - em <= VALIDADE_CONHECIDO_MS;
}

// Balde por IP real do cliente. O header CF-Connecting-IP só entra quando há
// proxy declarado (TRUST_PROXY) — sem isso qualquer um trocaria o header a
// cada tentativa e cairia num balde novo, anulando o bloqueio. Ver lib/rede.
function chave(req) {
  return ipDoCliente(req);
}

// Reserva a tentativa ANTES de conferir o PIN (ver lib/limiteTentativas)
function entrar(req) {
  const agora = Date.now();
  const k = chave(req);
  const conhecido = ipConhecido(k, agora);
  if (!conhecido) {
    falhasGlobais = falhasGlobais.filter((t) => agora - t < JANELA_GLOBAL_MS);
    if (agora < bloqueioGlobalAte) throw porIp.erroBloqueio(bloqueioGlobalAte, agora);
    if (falhasGlobais.length + emVooGlobal > MAX_FALHAS_GLOBAL) throw porIp.erroBloqueio(agora + 1000, agora);
  }
  porIp.entrar(k);
  req.tentativaLogin = { chave: k, conhecido };
  if (!conhecido) emVooGlobal += 1;
}

function sair(req) {
  if (!req.tentativaLogin) return;
  porIp.sair(req.tentativaLogin.chave);
  if (!req.tentativaLogin.conhecido) emVooGlobal -= 1;
  req.tentativaLogin = null;
}

function falhou(req) {
  const agora = Date.now();
  porIp.falhou(chave(req));
  falhasGlobais = falhasGlobais.filter((t) => agora - t < JANELA_GLOBAL_MS);
  falhasGlobais.push(agora);
  if (falhasGlobais.length > MAX_FALHAS_GLOBAL) {
    bloqueioGlobalAte = agora + BLOQUEIO_GLOBAL_MS;
    falhasGlobais = [];
  }
}

function ok(req) {
  const k = chave(req);
  porIp.ok(k);
  conhecidos.delete(k); // reinserir move para o fim (mais recente)
  conhecidos.set(k, Date.now());
  if (conhecidos.size > MAX_CONHECIDOS) conhecidos.delete(conhecidos.keys().next().value);
}

// Para os testes não vazarem estado entre suítes
function _resetar() {
  porIp.resetar();
  emVooGlobal = 0;
  falhasGlobais = [];
  bloqueioGlobalAte = 0;
  conhecidos.clear();
}

module.exports = { entrar, sair, falhou, ok, _resetar, MAX_FALHAS };

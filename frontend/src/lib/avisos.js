import { api } from './api';
import { ehNativo } from './servidor';

/*
 * Aviso de pedido online no celular do gerente (Web Push). Chega com o sistema
 * fechado e a tela bloqueada. Vale por APARELHO: só recebe onde foi ligado.
 */
const CHAVE = 'pdv.avisos'; // id da inscrição deste aparelho

const idSalvo = () => Number(localStorage.getItem(CHAVE)) || null;

const ehIphone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const instalado = () =>
  navigator.standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)').matches);

async function inscricaoAtual() {
  const registro = await navigator.serviceWorker.getRegistration();
  return { registro, inscricao: (await registro?.pushManager.getSubscription()) ?? null };
}

// ligado | desligado | instalar (iPhone fora do ícone) | bloqueado | incompativel
export async function estadoDosAvisos() {
  if (ehNativo()) return 'incompativel';
  // No iPhone o aviso só existe para site aberto pelo ícone da tela de início
  if (ehIphone() && !instalado()) return 'instalar';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'incompativel';
  if (Notification.permission === 'denied') return 'bloqueado';
  const { inscricao } = await inscricaoAtual();
  return inscricao && idSalvo() && Notification.permission === 'granted' ? 'ligado' : 'desligado';
}

function chaveEmBytes(base64url) {
  const texto = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(texto, (c) => c.charCodeAt(0));
}

const mesmaChave = (inscricao, bytes) => {
  const atual = inscricao.options?.applicationServerKey;
  if (!atual) return true; // navegador antigo não informa
  const a = new Uint8Array(atual);
  return a.length === bytes.length && a.every((b, i) => b === bytes[i]);
};

async function registrarNoServidor(chavePublica) {
  const chave = chaveEmBytes(chavePublica);
  const { registro, inscricao: atual } = await inscricaoAtual();
  if (!registro) throw new Error('Recarregue a página e tente de novo.');
  let inscricao = atual;
  if (inscricao && !mesmaChave(inscricao, chave)) {
    await inscricao.unsubscribe();
    inscricao = null;
  }
  inscricao ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  const { id } = await api.avisos.ligar(inscricao.toJSON());
  localStorage.setItem(CHAVE, String(id));
  return id;
}

// Chamar direto do toque no botão: sem o toque o iPhone nem pergunta.
export async function ligarAvisos(chavePublica) {
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error('O celular não autorizou os avisos.');
  return registrarNoServidor(chavePublica);
}

export async function desligarAvisos() {
  const id = idSalvo();
  if (id) await api.avisos.desligar(id);
  localStorage.removeItem(CHAVE);
  const { inscricao } = await inscricaoAtual();
  await inscricao?.unsubscribe();
}

export const testarAviso = () => api.avisos.testar(idSalvo());

// O navegador pode trocar o endereço do aparelho sozinho: ao abrir o sistema,
// reenvia o atual. Falha aqui é silenciosa, a próxima abertura tenta de novo.
export async function manterAvisosEmDia() {
  try {
    if (!idSalvo() || (await estadoDosAvisos()) === 'incompativel' || Notification.permission !== 'granted') return;
    const { chavePublica } = await api.avisos.situacao();
    await registrarNoServidor(chavePublica);
  } catch {
    /* tenta na próxima */
  }
}

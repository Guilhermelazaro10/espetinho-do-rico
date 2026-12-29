import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { estadoDosAvisos } from './avisos';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
let inscricao;

beforeEach(() => {
  inscricao = null;
  localStorage.clear();
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'default' });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => inscricao } }) },
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete navigator.serviceWorker; delete navigator.standalone; });

describe('estadoDosAvisos', () => {
  it('iPhone no Safari: pede o ícone antes, porque lá o aviso não existe', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
    vi.stubGlobal('PushManager', undefined);
    expect(await estadoDosAvisos()).toBe('instalar');
  });

  it('iPhone aberto pelo ícone: pode ligar', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    expect(await estadoDosAvisos()).toBe('desligado');
  });

  it('permissão negada aparece como bloqueado', async () => {
    Notification.permission = 'denied';
    expect(await estadoDosAvisos()).toBe('bloqueado');
  });

  it('só é ligado com permissão, inscrição e registro no servidor', async () => {
    Notification.permission = 'granted';
    inscricao = {};
    expect(await estadoDosAvisos()).toBe('desligado');
    localStorage.setItem('pdv.avisos', '7');
    expect(await estadoDosAvisos()).toBe('ligado');
  });
});

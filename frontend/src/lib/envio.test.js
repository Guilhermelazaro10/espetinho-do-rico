import { describe, it, expect } from 'vitest';
import { criarEnvio, novaChaveEnvio } from './envio';

describe('trava de envio', () => {
  it('segundo toque durante o envio é barrado', () => {
    const e = criarEnvio();
    expect(e.iniciar({ a: 1 })).toBeTruthy();
    expect(e.iniciar({ a: 1 })).toBeNull();
  });

  it('falhou: mesmo conteúdo repete a chave, conteúdo novo troca', () => {
    const e = criarEnvio();
    const k1 = e.iniciar({ a: 1 });
    e.liberar();
    expect(e.iniciar({ a: 1 })).toBe(k1);
    e.liberar();
    expect(e.iniciar({ a: 2 })).not.toBe(k1);
  });

  it('concluiu: lançamento igual logo depois é outro', () => {
    const e = criarEnvio();
    const k1 = e.iniciar({ a: 1 });
    e.concluir();
    e.liberar();
    expect(e.iniciar({ a: 1 })).not.toBe(k1);
  });

  it('gera chave também sem HTTPS (rede local)', () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(novaChaveEnvio()).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});

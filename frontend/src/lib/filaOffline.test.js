import { describe, it, expect, beforeEach, vi } from 'vitest';
import { adicionarNaFila, listarFila, reativarNaFila, removerDaFila, sincronizarFila } from './filaOffline';

beforeEach(() => localStorage.clear());

const pedido = { mesaId: 3, itens: [{ produtoId: 1, quantidade: 2 }] };

describe('fila offline de pedidos', () => {
  it('adiciona e lista pedidos pendentes', () => {
    adicionarNaFila(pedido);
    adicionarNaFila({ ...pedido, mesaId: 5 });

    const fila = listarFila();
    expect(fila).toHaveLength(2);
    expect(fila[0].mesaId).toBe(3);
    expect(fila[0].chave).toBeTruthy();
  });

  it('remove por chave', () => {
    const item = adicionarNaFila(pedido);
    removerDaFila(item.chave);
    expect(listarFila()).toHaveLength(0);
  });

  it('sincroniza: envia tudo quando a rede volta', async () => {
    adicionarNaFila(pedido);
    adicionarNaFila({ ...pedido, mesaId: 5 });
    const enviar = vi.fn().mockResolvedValue({});

    const resultado = await sincronizarFila(enviar);

    expect(enviar).toHaveBeenCalledTimes(2);
    expect(resultado).toEqual({ enviados: 2, recusados: 0, restantes: 0 });
  });

  it('preserva a fila se a rede ainda está fora', async () => {
    adicionarNaFila(pedido);
    const erroRede = Object.assign(new Error('sem rede'), { offline: true });
    const enviar = vi.fn().mockRejectedValue(erroRede);

    const resultado = await sincronizarFila(enviar);

    expect(resultado.restantes).toBe(1);
    expect(listarFila()).toHaveLength(1);
  });

  it('reenvia com a mesma chave da 1ª tentativa (o servidor não duplica)', async () => {
    adicionarNaFila({ ...pedido, chaveEnvio: 'chave-original' });
    const enviar = vi.fn().mockResolvedValue({});
    await sincronizarFila(enviar);
    expect(enviar).toHaveBeenCalledWith({ ...pedido, chaveEnvio: 'chave-original' });
  });

  it('rede voltando + relógio + toque ao mesmo tempo: cada pedido vai uma vez', async () => {
    adicionarNaFila(pedido);
    const enviar = vi.fn(() => new Promise((r) => setTimeout(r, 10)));
    await Promise.all([sincronizarFila(enviar), sincronizarFila(enviar), sincronizarFila(enviar)]);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(listarFila()).toHaveLength(0);
  });

  it.each([401, 408, 429, 500, 502, undefined])('erro %s não é culpa do pedido: fica na fila', async (status) => {
    adicionarNaFila(pedido);
    const enviar = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { status }));
    const r = await sincronizarFila(enviar);
    expect(r).toEqual({ enviados: 0, recusados: 0, restantes: 1 });
    expect(listarFila()[0].recusado).toBeUndefined();
  });

  it('recusado pelo servidor NÃO some: guarda o motivo, não insiste e não trava os outros', async () => {
    adicionarNaFila(pedido);
    adicionarNaFila({ ...pedido, mesaId: 5 });
    const recusa = Object.assign(new Error('Mesa aguardando pagamento'), { status: 409 });
    const enviar = vi.fn(({ mesaId }) => (mesaId === 3 ? Promise.reject(recusa) : Promise.resolve({})));

    expect(await sincronizarFila(enviar)).toEqual({ enviados: 1, recusados: 1, restantes: 1 });
    expect(listarFila()[0]).toMatchObject({ mesaId: 3, recusado: 'Mesa aguardando pagamento' });

    await sincronizarFila(enviar);
    expect(enviar).toHaveBeenCalledTimes(2); // não insistiu sozinho

    reativarNaFila(listarFila()[0].chave);
    enviar.mockResolvedValue({});
    expect((await sincronizarFila(enviar)).restantes).toBe(0);
  });
});

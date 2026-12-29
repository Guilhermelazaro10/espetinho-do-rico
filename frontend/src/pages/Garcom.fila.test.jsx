import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import Garcom from './Garcom';

vi.mock('../ui/toast', () => ({
  notificar: { sucesso: vi.fn(), erro: vi.fn(), brasa: vi.fn(), info: vi.fn() },
  ToasterGlobal: () => null,
}));
vi.mock('../hooks/useAtualizacaoAoVivo', () => ({ useAtualizacaoAoVivo: () => {} }));
vi.mock('../lib/dialogos', () => ({ confirmar: vi.fn() }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal()),
  api: { produtos: { listar: vi.fn() }, mesas: { listar: vi.fn() }, pedidos: { criar: vi.fn() } },
}));

import { api } from '../lib/api';
import { confirmar } from '../lib/dialogos';
import { adicionarNaFila, listarFila } from '../lib/filaOffline';

const recusa = Object.assign(new Error('Mesa aguardando pagamento'), { status: 409 });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.produtos.listar.mockResolvedValue([{ id: 1, nome: 'Carne', preco: 700, categoria: 'Espetinhos' }]);
  api.mesas.listar.mockResolvedValue([{ id: 30, numero: 3, status: 'OCUPADA' }]);
});

async function comPedidoRecusado() {
  adicionarNaFila({ mesaId: 30, mesaNumero: 3, resumo: '2× Carne', itens: [{ produtoId: 1, quantidade: 2 }] });
  api.pedidos.criar.mockRejectedValue(recusa);
  render(<Garcom aoSair={() => {}} />);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await screen.findByText(/pedido da mesa 3 não entrou/i);
}

describe('Garçom — pedido recusado não some', () => {
  it('mostra mesa, motivo e itens; tentar de novo envia com a mesma chave', async () => {
    await comPedidoRecusado();
    expect(screen.getByText('Mesa aguardando pagamento')).toBeTruthy();
    expect(screen.getByText('2× Carne')).toBeTruthy();

    api.pedidos.criar.mockResolvedValue({ id: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(listarFila()).toHaveLength(0));
    const [a, b] = api.pedidos.criar.mock.calls.map((c) => c[0].chaveEnvio);
    expect(a).toBe(b);
    expect(screen.queryByText(/não entrou/i)).toBeNull();
  });

  it('só descarta com confirmação', async () => {
    await comPedidoRecusado();
    confirmar.mockResolvedValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(confirmar).toHaveBeenCalled());
    expect(listarFila()).toHaveLength(1);

    confirmar.mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(listarFila()).toHaveLength(0));
  });
});

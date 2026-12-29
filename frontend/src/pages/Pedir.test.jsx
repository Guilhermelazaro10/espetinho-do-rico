import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

vi.mock('../lib/api', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, api: { publico: { cardapio: vi.fn(), pedir: vi.fn(), acompanhar: vi.fn() } } };
});
import { api } from '../lib/api';
import Pedir from './Pedir';

const loja = {
  nome: 'Espetinho do Rico', endereco: 'Rua X, 1', whatsapp: '', aberto: true, delivery: true,
  horario: 'Ter a Sáb, 17:00 às 23:30', proximaAbertura: null, bairros: [{ nome: 'Centro', taxa: 300 }],
};
const categorias = [
  { nome: 'Bebidas', itens: [{ id: 5, nome: 'Heineken 600ml', preco: 1500 }] },
  { nome: 'Espetinhos', itens: [{ id: 1, nome: 'Carne', preco: 700 }, { id: 2, nome: 'Maminha', preco: 1200 }] },
];
const abrir = async (extra = {}) => {
  api.publico.cardapio.mockResolvedValue({ loja: { ...loja, ...extra }, categorias });
  render(<Pedir />);
  await screen.findByRole('heading', { level: 1 });
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Tela do cliente', () => {
  it('abre em Espetinhos, veste o tema e tira o tema ao sair', async () => {
    await abrir();
    expect(screen.getAllByRole('heading', { level: 2 })[0].textContent).toBe('Espetinhos');
    expect(document.body.classList.contains('tema-pedir')).toBe(true);
    cleanup();
    expect(document.body.classList.contains('tema-pedir')).toBe(false);
  });

  it('a busca não perde o foco quando a primeira seção muda ou some', async () => {
    await abrir();
    const campo = screen.getByRole('searchbox');
    campo.focus();
    for (const v of ['hei', 'xyz', '']) {
      fireEvent.change(campo, { target: { value: v } });
      expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    }
  });

  it('dois toques em Confirmar mandam um pedido só, e guardam os itens', async () => {
    await abrir();
    api.publico.pedir.mockResolvedValue({ id: 9, codigo: 'c', total: 700, tipo: 'BALCAO', itens: [{ quantidade: 1, nome: 'Carne' }] });
    fireEvent.click(screen.getByRole('button', { name: /Buscar na loja/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar Carne' }));
    fireEvent.click(screen.getByRole('button', { name: /^Ver sacola/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Avançar/ }));
    fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Maria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pix' }));
    const confirmar = screen.getAllByRole('button', { name: 'Confirmar pedido' })[0];
    confirmar.click();
    confirmar.click();
    await screen.findByText('Recebemos seu pedido!');
    expect(api.publico.pedir).toHaveBeenCalledTimes(1);
    expect(api.publico.pedir.mock.calls[0][0]).toMatchObject({ tipo: 'BALCAO', itens: [{ produtoId: 1, quantidade: 1 }] });
    expect(JSON.parse(localStorage.getItem('pedir.pedidos'))[0].itens[0]).toMatchObject({ produtoId: 1, nome: 'Carne', quantidade: 1 });
  });

  it('pedir de novo monta a sacola com o preço atual e avisa o que não tem', async () => {
    localStorage.setItem('pedir.pedidos', JSON.stringify([{
      id: 3, codigo: 'x', total: 100, tipo: 'DELIVERY', criadoEm: 1,
      itens: [{ produtoId: 2, nome: 'Maminha', quantidade: 2 }, { produtoId: 99, nome: 'Picanha', quantidade: 1 }],
    }]));
    localStorage.setItem('pedir.cliente', JSON.stringify({ nome: 'Maria Silva' }));
    await abrir();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/, Maria!/));
    fireEvent.click(screen.getByRole('button', { name: /Pedir de novo/ }));
    const sacola = within(screen.getByRole('dialog'));
    expect(sacola.getAllByText(/24,00/).length).toBeGreaterThan(0);
    expect(sacola.getByText('Hoje não temos: Picanha.')).toBeTruthy();
  });

  it('delivery pausado: não deixa escolher receber em casa', async () => {
    await abrir({ delivery: false });
    expect(screen.getByRole('button', { name: /Receber em casa/ }).disabled).toBe(true);
  });

  it('loja fechada mostra quando abre e oferece agendar', async () => {
    await abrir({ aberto: false, proximaAbertura: 'hoje às 17:00' });
    expect(screen.getAllByText(/abre hoje às 17:00/i).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar Carne' }));
    fireEvent.click(screen.getByRole('button', { name: /^Ver sacola/ }));
    expect(screen.getByRole('button', { name: 'Agendar pedido' })).toBeTruthy();
  });
});

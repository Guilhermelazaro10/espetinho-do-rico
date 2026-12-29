import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

// O alarme repete até alguém responder; pedido agendado não toca com a loja fechada.
let avisarMudanca;
vi.mock('./useAtualizacaoAoVivo', () => ({ useAtualizacaoAoVivo: (f) => { avisarMudanca = f; } }));
vi.mock('../lib/som', () => ({ tocarCampainha: vi.fn(), somLiberado: () => true }));
vi.mock('../ui/toast', () => ({ notificar: { brasa: vi.fn() } }));
vi.mock('../lib/api', () => ({ api: { pedidos: { listarPendentes: vi.fn() }, loja: { estado: vi.fn() } } }));

import { api } from '../lib/api';
import { tocarCampainha } from '../lib/som';
import { notificar } from '../ui/toast';
import FaixaAlarme from '../components/FaixaAlarme';
import { INTERVALO_ALARME_MS, useAlarmePedidos } from './useAlarmePedidos';

const pedido = (id, extra) => ({ id, criadoEm: new Date().toISOString(), ...extra });
const Tela = () => <FaixaAlarme esperando={useAlarmePedidos()} />;
const abrir = async () => { render(<Tela />); await act(async () => {}); };
const mudar = async (lista) => { api.pedidos.listarPendentes.mockResolvedValue(lista); await act(async () => { await avisarMudanca(); }); };
const passar = (ms) => act(async () => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); api.pedidos.listarPendentes.mockResolvedValue([]); });
afterEach(() => vi.useRealTimers());

describe('alarme de pedido online', () => {
  it('sem pedido esperando fica quieto', async () => {
    await abrir();
    await passar(INTERVALO_ALARME_MS * 5);
    expect(tocarCampainha).not.toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('repete até o pedido ser respondido e então para', async () => {
    await abrir();
    await mudar([pedido(1)]);
    expect(tocarCampainha).toHaveBeenCalledTimes(1);
    expect(notificar.brasa).not.toHaveBeenCalled(); // a faixa já diz isso
    expect(screen.getByRole('link').getAttribute('href')).toBe('#/delivery');
    await passar(INTERVALO_ALARME_MS * 10);
    expect(tocarCampainha).toHaveBeenCalledTimes(11);
    await mudar([]);
    await passar(INTERVALO_ALARME_MS * 10);
    expect(tocarCampainha).toHaveBeenCalledTimes(11);
  });

  it('responder um de dois mantém o alarme', async () => {
    await abrir();
    await mudar([pedido(1), pedido(2)]);
    expect(screen.getByText(/2 pedidos online esperando/)).toBeTruthy();
    await mudar([pedido(2)]);
    tocarCampainha.mockClear();
    await passar(INTERVALO_ALARME_MS);
    expect(tocarCampainha).toHaveBeenCalledTimes(1);
  });

  it('já toca ao abrir a tela com pedido esperando', async () => {
    api.pedidos.listarPendentes.mockResolvedValue([pedido(1)]);
    await abrir();
    expect(tocarCampainha).toHaveBeenCalledTimes(1);
  });

  it('agendado com a loja fechada toca uma vez; quando abre, entra no alarme', async () => {
    api.loja.estado.mockResolvedValue({ aberta: false });
    await abrir();
    await mudar([pedido(1, { agendadoPara: 'hoje às 17:00' })]);
    await passar(INTERVALO_ALARME_MS * 5);
    expect(tocarCampainha).toHaveBeenCalledTimes(1);
    expect(notificar.brasa).toHaveBeenCalledTimes(1);
    api.loja.estado.mockResolvedValue({ aberta: true });
    await mudar([pedido(1, { agendadoPara: 'hoje às 17:00' })]);
    await passar(INTERVALO_ALARME_MS);
    expect(tocarCampainha).toHaveBeenCalledTimes(3);
  });

  it('queda de rede não cala o alarme', async () => {
    await abrir();
    await mudar([pedido(1)]);
    api.pedidos.listarPendentes.mockRejectedValue(new Error('sem rede'));
    await act(async () => { await avisarMudanca(); });
    tocarCampainha.mockClear();
    await passar(INTERVALO_ALARME_MS);
    expect(tocarCampainha).toHaveBeenCalledTimes(1);
  });
});

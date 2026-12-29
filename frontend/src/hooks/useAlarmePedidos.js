import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { tocarCampainha } from '../lib/som';
import { notificar } from '../ui/toast';
import { useAtualizacaoAoVivo } from './useAtualizacaoAoVivo';

export const INTERVALO_ALARME_MS = 6000;

/*
 * Pedido online sem resposta: a campainha repete até alguém Aceitar ou Recusar.
 * Um "din-don" só se perdia no movimento, e metade dos pedidos esperava mais
 * de dez minutos.
 *
 * Pedido AGENDADO (feito com a loja fechada) toca uma vez ao chegar e só entra
 * no alarme quando a loja abre: ninguém o responde de manhã.
 */
export function useAlarmePedidos() {
  const [esperando, setEsperando] = useState([]);
  const vistos = useRef(null); // null = ainda não carregou nada

  const recarregar = useCallback(async () => {
    try {
      const pendentes = await api.pedidos.listarPendentes();
      const temAgendado = pendentes.some((p) => p.agendadoPara);
      const aberta = temAgendado ? (await api.loja.estado()).aberta !== false : true;
      const urgentes = pendentes.filter((p) => !p.agendadoPara || aberta);

      const novos = vistos.current ? pendentes.filter((p) => !vistos.current.has(p.id)) : [];
      vistos.current = new Set(pendentes.map((p) => p.id));
      // Com urgente na fila a faixa e o alarme já avisam
      if (novos.length && !urgentes.length) {
        notificar.brasa('Pedido online agendado', 'Está na aba Delivery');
        tocarCampainha();
      }
      setEsperando(urgentes);
    } catch {
      /* sem rede: mantém o último estado; o próximo ciclo tenta de novo */
    }
  }, []);

  useEffect(() => {
    recarregar();
  }, [recarregar]);
  useAtualizacaoAoVivo(recarregar);

  const tocando = esperando.length > 0;
  useEffect(() => {
    if (!tocando) return undefined;
    tocarCampainha();
    const t = setInterval(tocarCampainha, INTERVALO_ALARME_MS);
    return () => clearInterval(t);
  }, [tocando]);

  return esperando;
}

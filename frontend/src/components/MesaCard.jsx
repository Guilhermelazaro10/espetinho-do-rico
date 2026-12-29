import { Clock } from 'lucide-react';
import { moeda } from '../lib/api';
import { desdeMin } from '../lib/datas';
import { STATUS_MESA } from '../lib/constantes';

/*
 * Card de mesa do mapa do salão. O estado é a cor do card inteiro, para achar
 * a mesa de longe (o texto completo fica no aria-label e no title):
 *   Livre   → branco
 *   Ocupada → vermelho, letra branca
 *   Conta   → amarelo (conta solicitada/impressa)
 *
 * Faixas fixas: topo (selo), centro (número) e base (tempo e valor). O card
 * tem sempre a mesma altura e o número fica sempre no mesmo lugar, com ou sem
 * consumo — o olho acha a mesa pela posição.
 */
const ESTILOS = {
  [STATUS_MESA.LIVRE]: {
    card: 'border-white bg-white text-carvao hover:border-creme-escuro',
    curto: 'Livre',
    completo: 'Livre',
  },
  [STATUS_MESA.OCUPADA]: {
    card: 'border-rico-red bg-rico-red text-white hover:border-vinho-profundo hover:bg-vinho-profundo',
    curto: 'Ocupada',
    completo: 'Ocupada',
  },
  [STATUS_MESA.AGUARDANDO_PAGAMENTO]: {
    card: 'border-ouro bg-ouro text-carvao',
    curto: 'Conta',
    completo: 'Conta solicitada',
  },
};

// Valores antigos que ainda podem vir de bancos não migrados
const ESTILOS_LEGADOS = {
  livre: ESTILOS[STATUS_MESA.LIVRE],
  ocupada: ESTILOS[STATUS_MESA.OCUPADA],
  fechando: ESTILOS[STATUS_MESA.AGUARDANDO_PAGAMENTO],
};

export default function MesaCard({ mesa, total, desde, selecionada, aoClicar }) {
  const estilo = ESTILOS[mesa.status] ?? ESTILOS_LEGADOS[mesa.status] ?? ESTILOS[STATUS_MESA.LIVRE];
  const ocupada = estilo !== ESTILOS[STATUS_MESA.LIVRE];
  const numero = String(mesa.numero).padStart(2, '0');
  const rotulo = [
    `Mesa ${mesa.numero}`,
    estilo.completo,
    mesa.taxaAtiva ? 'taxa de serviço de 10%' : null,
    total > 0 ? moeda(total) : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-label={rotulo}
      aria-pressed={selecionada || undefined}
      title={estilo.completo}
      className={`grid h-[148px] w-full grid-rows-[24px_1fr_42px] rounded-2xl border-2 px-3.5 pb-2.5 pt-3 text-center transition-colors ${estilo.card} ${
        selecionada ? 'outline-4 outline-offset-2 outline-carvao-profundo' : ''
      }`}
    >
      {/* Topo: estado curto (nunca quebra) e o 10% quando a taxa está ativa */}
      <span className="flex items-center justify-between gap-1">
        <span className="whitespace-nowrap text-rotulo font-semibold">
          {estilo.curto}
        </span>
        {mesa.taxaAtiva && (
          <span className="inline-flex h-6 items-center rounded-full bg-white px-2 text-xs font-bold text-carvao tabular-nums">
            10%
          </span>
        )}
      </span>

      {/* Centro: número sempre no mesmo lugar */}
      <span className="flex items-center justify-center font-display text-[2.75rem] leading-none tabular-nums">
        {numero}
      </span>

      {/* Base: tempo e valor (vazia na mesa livre, mas ocupa o mesmo espaço) */}
      <span className="flex flex-col items-center justify-end gap-1">
        {ocupada && desde && (
          <span className="inline-flex items-center gap-1 text-rotulo font-medium leading-none">
            <Clock size={12} aria-hidden="true" /> {desdeMin(desde)}
          </span>
        )}
        {total > 0 && <span className="text-lg font-bold leading-none tabular-nums">{moeda(total)}</span>}
      </span>
    </button>
  );
}

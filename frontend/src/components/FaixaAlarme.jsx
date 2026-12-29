import { BellRing, ChevronRight } from 'lucide-react';
import { desdeMin } from '../lib/datas';
import { plural } from '../lib/plural';
import { somLiberado } from '../lib/som';

// Faixa do alarme: fica à vista até o pedido online ser respondido.
export default function FaixaAlarme({ esperando }) {
  if (!esperando.length) return null;
  const maisAntigo = esperando.reduce((a, b) => (new Date(a.criadoEm) < new Date(b.criadoEm) ? a : b));
  const tempo = desdeMin(maisAntigo.criadoEm);
  return (
    <a
      href="#/delivery"
      className="flex min-h-13 items-center gap-3 bg-ouro px-4 py-2 text-carvao transition-colors hover:bg-ouro/90 sm:px-6 lg:px-8"
    >
      <BellRing size={22} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 text-sm font-bold leading-snug" role="status">
        {plural(esperando.length, 'pedido online', 'pedidos online')} esperando
        <span className="block text-rotulo font-semibold">
          {!somLiberado() ? 'Toque na tela para ligar o som' : tempo === 'agora' ? 'Chegou agora' : `Chegou ${tempo}`}
        </span>
      </span>
      <span className="flex shrink-0 items-center text-sm font-bold">
        Responder <ChevronRight size={18} aria-hidden="true" />
      </span>
    </a>
  );
}

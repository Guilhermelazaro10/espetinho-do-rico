import { useCallback, useEffect, useState } from 'react';
import { Flame, CheckCheck, Timer, ArrowLeft, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { minutosDesde } from '../lib/datas';
import { notificar, ToasterGlobal } from '../ui/toast';
import { useAtualizacaoAoVivo } from '../hooks/useAtualizacaoAoVivo';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useAlarmePedidos } from '../hooks/useAlarmePedidos';
import LogoOficial from '../components/LogoOficial';
import FaixaAlarme from '../components/FaixaAlarme';

/*
 * KDS — tela da chapa (cozinha). Ticket branco sobre vinho, letra grande, leitura à
 * distância; o que já está na chapa fica amarelo.
 * Fluxo: Na fila (aberto) → Na chapa (em_preparo) → Entregue.
 */
export default function Cozinha() {
  const [pedidos, setPedidos] = useState([]);
  const esperando = useAlarmePedidos();

  const recarregar = useCallback(async () => {
    try {
      const todos = await api.pedidos.listarAbertos();
      setPedidos(todos.filter((p) => ['aberto', 'em_preparo'].includes(p.status)));
    } catch {
      /* banner de conexão fica a cargo do caixa; aqui só mantém o último estado */
    }
  }, []);

  useEffect(() => {
    recarregar();
  }, [recarregar]);
  useAtualizacaoAoVivo(recarregar);

  async function avancar(pedido) {
    const proximo = pedido.status === 'aberto' ? 'em_preparo' : 'entregue';
    const ref = tituloPedido(pedido);
    try {
      await api.pedidos.atualizarStatus(pedido.id, proximo);
      if (proximo === 'entregue') {
        notificar.sucesso(`${ref} pronto`, `Comanda #${pedido.id} entregue`);
      } else {
        notificar.brasa('Na chapa!', `Comanda #${pedido.id} · ${ref}`);
      }
      await recarregar();
    } catch (e) {
      notificar.erro('Não foi possível atualizar', e.message);
      await recarregar();
    }
  }

  // A chapa trabalha por ordem de chegada: o mais antigo primeiro. A API
  // devolve do mais novo para o mais antigo (criadoEm desc), por isso reordena.
  const porChegada = (a, b) => new Date(a.criadoEm) - new Date(b.criadoEm);
  const naFila = pedidos.filter((p) => p.status === 'aberto').sort(porChegada);
  const naChapa = pedidos.filter((p) => p.status === 'em_preparo').sort(porChegada);

  // 1280px+: três colunas — fila, na chapa e o transbordo da fila (a fila longa
  // continua na terceira coluna em vez de empurrar a tela para baixo).
  const tresColunas = useMediaQuery('(min-width: 1280px)');
  const metade = Math.ceil(naFila.length / 2);
  const filaPrincipal = tresColunas && naFila.length > 1 ? naFila.slice(0, metade) : naFila;
  const filaTransbordo = tresColunas && naFila.length > 1 ? naFila.slice(metade) : [];

  return (
    <div className="min-h-dvh bg-carvao-profundo text-white">
      <ToasterGlobal />

      <header className="safe-area-header-top sticky top-0 z-20 flex items-center justify-between gap-3 bg-carvao-profundo px-4 pb-3 xl:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <span className="w-[88px] shrink-0 md:w-[112px]"><LogoOficial alt="Espetinho do Rico" /></span>
          <h1 className="font-display text-2xl leading-none md:text-3xl">Cozinha</h1>
        </div>
        <a
          href="#/"
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/12 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
        >
          <ArrowLeft size={18} aria-hidden="true" /> Caixa
        </a>
      </header>
      <FaixaAlarme esperando={esperando} />

      <main className="safe-area-kds-bottom mx-auto grid max-w-6xl grid-cols-1 gap-6 p-4 md:grid-cols-2 xl:max-w-[1440px] xl:grid-cols-3 xl:p-6">
        <Coluna
          titulo={`Na fila · ${naFila.length}`}
          vazio="Nenhum pedido aguardando"
          pedidos={filaPrincipal}
          rotuloAcao="Iniciar preparo"
          IconeAcao={Flame}
          corBotao="bg-rico-red text-white hover:bg-vinho-profundo"
          aoAgir={avancar}
        />
        <Coluna
          titulo={`Na chapa · ${naChapa.length}`}
          vazio="Nada na chapa agora"
          pedidos={naChapa}
          rotuloAcao="Marcar entregue"
          IconeAcao={CheckCheck}
          naChapa
          corBotao="bg-carvao-profundo text-white hover:bg-vinho-medio"
          aoAgir={avancar}
        />
        {tresColunas && (
          <Coluna
            titulo="Na fila · continuação"
            vazio="A fila cabe na primeira coluna"
            pedidos={filaTransbordo}
            rotuloAcao="Iniciar preparo"
            IconeAcao={Flame}
            corBotao="bg-rico-red text-white hover:bg-vinho-profundo"
            aoAgir={avancar}
          />
        )}
      </main>
    </div>
  );
}

// Título do ticket por canal: mesa, delivery ou balcão (delivery/balcão não têm mesa)
export function tituloPedido(pedido) {
  if (pedido.tipo === 'DELIVERY') return `Delivery${pedido.clienteNome ? ` · ${pedido.clienteNome}` : ''}`;
  if (pedido.tipo === 'BALCAO') return `Balcão${pedido.clienteNome ? ` · ${pedido.clienteNome}` : ''}`;
  return `Mesa ${String(pedido.mesa?.numero ?? pedido.mesaId ?? '?').padStart(2, '0')}`;
}

function Coluna({ titulo, vazio, pedidos, rotuloAcao, IconeAcao, corBotao, aoAgir, naChapa = false }) {
  return (
    <section aria-label={titulo} className="min-w-0">
      <h2 className="mb-3 font-display text-xl text-white tabular-nums md:text-2xl">{titulo}</h2>
      {pedidos.length === 0 ? (
        <p className="rounded-2xl bg-white/8 px-4 py-10 text-center text-base text-white/85">
          {vazio}
        </p>
      ) : (
        <ul className="space-y-3">
          {pedidos.map((pedido) => {
            const minutos = minutosDesde(pedido.criadoEm);
            return (
              <li key={pedido.id} className={`animate-card-entrada rounded-3xl p-4 text-carvao md:p-5 ${naChapa ? 'bg-ouro' : 'bg-white'}`}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0 break-words font-display text-3xl leading-none md:text-4xl">{tituloPedido(pedido)}</h3>
                  {/* Tempo de espera: nunca quebra linha */}
                  <span
                    className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-base font-bold tabular-nums md:text-xl ${
                      minutos >= 15
                        ? 'bg-rico-red text-white'
                        : minutos >= 8
                          ? 'bg-atencao text-white'
                          : 'bg-fundo text-carvao'
                    }`}
                  >
                    <Timer size={18} aria-hidden="true" /> {minutos} min
                  </span>
                </div>
                {pedido.pagoAntecipado && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-ok px-3 py-1 text-rotulo font-bold text-white">
                    <CheckCheck size={13} aria-hidden="true" /> Pago · venda rápida
                  </span>
                )}
                <ul className="mt-4 space-y-3">
                  {pedido.itens.map((item) => (
                    <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 text-xl leading-tight md:text-[1.75rem]">
                      <span className={`min-w-[2.4ch] font-extrabold tabular-nums ${naChapa ? '' : 'text-rico-red'}`}>
                        {item.quantidade}×
                      </span>
                      <span className="break-words font-bold">{item.produto.nome}</span>
                      {item.observacao && (
                        <p className="col-span-2 mt-2 flex items-start gap-2 rounded-xl bg-carvao-profundo px-3 py-2 text-base font-bold text-white md:text-xl">
                          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-ouro" aria-hidden="true" /> {item.observacao}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => aoAgir(pedido)}
                  className={`mt-5 flex min-h-16 w-full items-center justify-center gap-2.5 rounded-full text-xl font-bold transition-colors ${corBotao}`}
                >
                  <IconeAcao size={24} aria-hidden="true" /> {rotuloAcao}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

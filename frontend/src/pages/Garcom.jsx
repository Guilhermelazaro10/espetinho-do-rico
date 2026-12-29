import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Delete, ArrowRight, Beef, Beer, UtensilsCrossed,
  Plus, Minus, Trash2, Send, Loader2, Monitor, LogOut, CloudOff, RefreshCw,
  ShoppingCart, X, Search, ArrowLeft, CheckCircle2, ChevronRight,
} from 'lucide-react';
import { api, moeda } from '../lib/api';
import { notificar, ToasterGlobal } from '../ui/toast';
import { adicionarNaFila, listarFila, reativarNaFila, removerDaFila, sincronizarFila } from '../lib/filaOffline';
import { criarEnvio } from '../lib/envio';
import { confirmar } from '../lib/dialogos';
import { useAtualizacaoAoVivo } from '../hooks/useAtualizacaoAoVivo';
import { plural } from '../lib/plural';
import LogoOficial from '../components/LogoOficial';

const ICONES_CATEGORIA = { Espetinhos: Beef, Bebidas: Beer, Guarnições: UtensilsCrossed };

export default function Garcom({ aoSair }) {
  const [etapa, setEtapa] = useState('mesa');
  const [numero, setNumero] = useState('');
  const [mesa, setMesa] = useState(null);
  const [abrindo, setAbrindo] = useState(false);
  const [produtos, setProdutos] = useState([]);
  const [erroCardapio, setErroCardapio] = useState(false);
  const [categoria, setCategoria] = useState(null);
  const [busca, setBusca] = useState('');
  const [carrinho, setCarrinho] = useState([]);
  const [comandaAberta, setComandaAberta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [fila, setFila] = useState(listarFila);
  const [envio] = useState(criarEnvio);
  const tamanhoFila = fila.length;
  const recusados = fila.filter((p) => p.recusado);

  const carregarCardapio = useCallback(() => {
    setErroCardapio(false);
    api.produtos
      .listar()
      .then(setProdutos)
      .catch((e) => {
        setErroCardapio(true);
        notificar.erro('Cardápio indisponível', e.message);
      });
  }, []);

  useEffect(() => {
    carregarCardapio();
  }, [carregarCardapio]);

  // Tempo real: produto que o gerente esgota/reativa some/volta na hora,
  // sem toast (o recarregar manual já dá o feedback de erro).
  const atualizarCardapioSilencioso = useCallback(() => {
    api.produtos.listar().then(setProdutos).catch(() => {});
  }, []);
  useAtualizacaoAoVivo(atualizarCardapioSilencioso);

  const sincronizar = useCallback(async () => {
    if (listarFila().length === 0) return;
    const resultado = await sincronizarFila((p) => api.pedidos.criar(p));
    setFila(listarFila());
    if (resultado.enviados > 0) {
      notificar.sucesso(plural(resultado.enviados, 'pedido enviado', 'pedidos enviados'), 'Fila sincronizada');
    }
    if (resultado.recusados > 0) {
      notificar.erro(plural(resultado.recusados, 'pedido não entrou', 'pedidos não entraram'), 'Veja o motivo no topo da tela');
    }
  }, []);

  useEffect(() => {
    window.addEventListener('online', sincronizar);
    const timer = setInterval(sincronizar, 30000);
    return () => {
      window.removeEventListener('online', sincronizar);
      clearInterval(timer);
    };
  }, [sincronizar]);

  const categorias = useMemo(
    () => [...new Set(produtos.map((p) => p.categoria))],
    [produtos]
  );

  useEffect(() => {
    if (!categoria && categorias.length) setCategoria(categorias[0]);
  }, [categorias, categoria]);

  const total = carrinho.reduce((s, l) => s + l.produto.preco * l.quantidade, 0);
  const totalItens = carrinho.reduce((s, l) => s + l.quantidade, 0);

  async function abrirMesa() {
    if (abrindo || !numero) return;
    setAbrindo(true);
    try {
      const mesas = await api.mesas.listar();
      const alvo = mesas.find((m) => m.numero === Number(numero));
      if (!alvo) {
        notificar.erro(`Mesa ${numero} não existe`, 'Confira o número e tente novamente');
        return;
      }
      if (alvo.status === 'fechando') {
        notificar.erro(`Mesa ${alvo.numero} aguardando conta`, 'Peça ao caixa para reabrir');
        return;
      }
      setMesa(alvo);
      setEtapa('cardapio');
      setComandaAberta(false);
    } catch (e) {
      notificar.erro('Não foi possível abrir a mesa', e.message);
    } finally {
      setAbrindo(false);
    }
  }

  function adicionarProduto(produto) {
    setCarrinho((linhas) => {
      const i = linhas.findIndex((l) => l.produto.id === produto.id && !l.observacao);
      if (i >= 0) {
        const novas = [...linhas];
        novas[i] = { ...novas[i], quantidade: novas[i].quantidade + 1 };
        return novas;
      }
      return [...linhas, { produto, quantidade: 1, observacao: '' }];
    });
    if (navigator.vibrate) navigator.vibrate(18);
  }

  function mudarQuantidade(indice, delta) {
    setCarrinho((linhas) =>
      linhas
        .map((l, i) => (i === indice ? { ...l, quantidade: l.quantidade + delta } : l))
        .filter((l) => l.quantidade > 0)
    );
  }

  function mudarObservacao(indice, observacao) {
    setCarrinho((linhas) => linhas.map((l, i) => (i === indice ? { ...l, observacao } : l)));
  }

  function trocarMesa() {
    setMesa(null);
    setNumero('');
    setBusca('');
    setComandaAberta(false);
    setEtapa('mesa');
  }

  function limparComanda() {
    setCarrinho([]);
    trocarMesa();
  }

  function tentarDeNovo(chave) {
    reativarNaFila(chave);
    setFila(listarFila());
    sincronizar();
  }

  async function descartarDaFila(p) {
    const ok = await confirmar({
      titulo: `Descartar o pedido da mesa ${p.mesaNumero ?? ''}?`,
      mensagem: 'Ele não foi para a cozinha. Descarte só se já lançou de novo ou se o cliente desistiu.',
      confirmarRotulo: 'Descartar',
      perigo: true,
    });
    if (!ok) return;
    removerDaFila(p.chave);
    setFila(listarFila());
  }

  async function enviarPedido() {
    if (carrinho.length === 0) return;
    const corpo = {
      mesaId: mesa.id,
      itens: carrinho.map((l) => ({
        produtoId: l.produto.id,
        quantidade: l.quantidade,
        observacao: l.observacao.trim() || undefined,
      })),
    };
    const chaveEnvio = envio.iniciar(corpo); // null = já tem um envio em curso
    if (!chaveEnvio) return;
    setEnviando(true);
    try {
      await api.pedidos.criar({ ...corpo, chaveEnvio });
      envio.concluir();
      notificar.sucesso(`Pedido da mesa ${mesa.numero} enviado`, `${plural(totalItens, 'item', 'itens')} · ${moeda(total)}`);
      limparComanda();
    } catch (e) {
      if (e.offline) {
        adicionarNaFila({
          ...corpo,
          chaveEnvio,
          mesaNumero: mesa.numero,
          resumo: carrinho.map((l) => `${l.quantidade}× ${l.produto.nome}`).join(', '),
        });
        envio.concluir();
        setFila(listarFila());
        notificar.brasa(`Pedido da mesa ${mesa.numero} na fila`, 'Será enviado quando a rede voltar');
        limparComanda();
      } else {
        notificar.erro('Pedido não enviado', `${e.message} - os itens continuam na comanda`);
      }
    } finally {
      envio.liberar();
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white text-carvao">
      <ToasterGlobal />

      <header className="sticky top-0 z-30 bg-carvao-profundo px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            {etapa === 'cardapio' ? (
              <button
                onClick={trocarMesa}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/12 text-white active:bg-ouro active:text-carvao"
                aria-label="Voltar para escolher mesa"
              >
                <ArrowLeft size={22} />
              </button>
            ) : (
              <span className="w-[104px] shrink-0"><LogoOficial alt="Espetinho do Rico" /></span>
            )}
            {etapa === 'cardapio' && mesa && (
              <h1 className="whitespace-nowrap font-display text-[clamp(1.3rem,7.2vw,2rem)] leading-none">Mesa {String(mesa.numero).padStart(2, '0')}</h1>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {tamanhoFila > 0 && (
              <button
                onClick={sincronizar}
                className="flex h-12 items-center gap-1.5 rounded-full bg-ouro px-4 text-sm font-bold text-carvao"
                aria-label={`${tamanhoFila} pedidos na fila offline`}
              >
                <CloudOff size={17} /> {tamanhoFila}
              </button>
            )}
            <a
              href="#/"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-white active:bg-ouro active:text-carvao"
              aria-label="Ir para o caixa"
            >
              <Monitor size={20} />
            </a>
            <button
              onClick={aoSair}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-white active:bg-ouro active:text-carvao"
              aria-label="Sair"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>

      {recusados.length > 0 && (
        <section
          role="alert"
          aria-label="Pedidos que não entraram"
          className="mx-auto w-full max-w-md space-y-2 px-3 pt-3"
        >
          {recusados.map((p) => (
            <div key={p.chave} className="rounded-2xl bg-erro-fundo p-4 text-carvao">
              <p className="text-base font-bold text-rico-red">
                Pedido da mesa {p.mesaNumero ?? '?'} não entrou
              </p>
              <p className="mt-0.5 text-sm">{p.recusado}</p>
              {p.resumo && <p className="mt-1 text-sm font-semibold">{p.resumo}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  onClick={() => tentarDeNovo(p.chave)}
                  className="min-h-12 rounded-full bg-rico-red text-sm font-bold text-white"
                >
                  Tentar de novo
                </button>
                <button
                  onClick={() => descartarDaFila(p)}
                  className="min-h-12 rounded-full bg-white text-sm font-bold text-carvao"
                >
                  Descartar
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {etapa === 'mesa' ? (
        <TelaMesa
          numero={numero}
          setNumero={setNumero}
          abrirMesa={abrirMesa}
          abrindo={abrindo}
          erroCardapio={erroCardapio}
          recarregarCardapio={carregarCardapio}
        />
      ) : (
        <TelaCardapio
          cardapio={{ categorias, categoria, setCategoria, produtos, busca, setBusca }}
          comanda={{ linhas: carrinho, total, totalItens, enviando, comandaAberta, setComandaAberta }}
          acoes={{ adicionarProduto, mudarQuantidade, mudarObservacao, enviarPedido }}
        />
      )}
    </div>
  );
}

function TelaMesa({ numero, setNumero, abrirMesa, abrindo, erroCardapio, recarregarCardapio }) {
  const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'limpar', '0', 'apagar'];

  function digitar(tecla) {
    if (tecla === 'limpar') return setNumero('');
    if (tecla === 'apagar') return setNumero((n) => n.slice(0, -1));
    setNumero((n) => (n + tecla).slice(0, 3));
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
      {erroCardapio && (
        <button
          onClick={recarregarCardapio}
          className="mb-3 flex min-h-14 items-center justify-center gap-2 rounded-full bg-ouro px-4 py-3 text-sm font-bold text-carvao"
        >
          <RefreshCw size={18} /> Recarregar cardápio
        </button>
      )}

      <div className="flex flex-1 flex-col">
        <div className="grid min-h-32 flex-1 place-content-center justify-items-center gap-3">
          <h1 className="font-display text-2xl">Digite a mesa</h1>
          <span className={`font-display text-[5.5rem] leading-none tabular-nums ${numero ? 'text-rico-red' : 'text-rico-wood'}`}>
            {numero || '00'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {teclas.map((tecla) => (
            <button
              key={tecla}
              onClick={() => digitar(tecla)}
              className="flex min-h-[clamp(60px,9.4svh,88px)] items-center justify-center rounded-[22px] bg-fundo font-display text-3xl text-carvao active:bg-ouro"
              aria-label={tecla === 'apagar' ? 'Apagar' : tecla === 'limpar' ? 'Limpar' : tecla}
            >
              {tecla === 'apagar' ? (
                <Delete size={26} />
              ) : tecla === 'limpar' ? (
                <span className="font-sans text-base font-bold tracking-normal">Limpar</span>
              ) : (
                tecla
              )}
            </button>
          ))}
        </div>

        <button
          onClick={abrirMesa}
          disabled={!numero || abrindo}
          className="mt-3 flex min-h-[68px] w-full items-center justify-center gap-2 rounded-full bg-rico-red text-xl font-bold text-white transition-colors active:bg-vinho-profundo disabled:cursor-not-allowed disabled:bg-creme-escuro disabled:text-carvao-suave"
        >
          {abrindo ? (
            <>
              <Loader2 size={24} className="animate-spin" /> Abrindo
            </>
          ) : (
            <>
              Abrir mesa {numero && `${Number(numero)}`} <ArrowRight size={24} />
            </>
          )}
        </button>
      </div>
    </main>
  );
}

function TelaCardapio({ cardapio, comanda, acoes }) {
  const { categorias, categoria, setCategoria, produtos, busca, setBusca } = cardapio;
  const { linhas, total, totalItens, enviando, comandaAberta, setComandaAberta } = comanda;

  const visiveis = produtos.filter((p) => {
    const mesmaCategoria = p.categoria === categoria;
    const termo = busca.trim().toLowerCase();
    return mesmaCategoria && (!termo || p.nome.toLowerCase().includes(termo));
  });

  const qtdPorProduto = useMemo(() => {
    const m = {};
    for (const l of linhas) m[l.produto.id] = (m[l.produto.id] || 0) + l.quantidade;
    return m;
  }, [linhas]);

  function aoMudarCategoria(nome) {
    setCategoria(nome);
    document.scrollingElement?.scrollTo?.({ top: 0 });
  }

  return (
    <>
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-48 pt-4">
        <label className="flex min-h-14 items-center gap-3 rounded-full bg-fundo px-5 focus-within:outline-2 focus-within:outline-rico-red">
          <Search size={20} className="text-carvao-suave" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar item"
            className="min-w-0 flex-1 bg-transparent text-base font-semibold text-carvao outline-none"
          />
          {busca && (
            <button onClick={() => setBusca('')} className="grid place-items-center rounded-full text-carvao active:bg-creme-escuro" aria-label="Limpar busca">
              <X size={18} />
            </button>
          )}
        </label>

        {/* Fica presa sob o topo: trocar de categoria sem voltar a rolar tudo */}
        <div className="sem-barra sticky top-[calc(max(0.75rem,env(safe-area-inset-top))+60px)] z-20 -mx-4 flex gap-2 overflow-x-auto bg-white px-4 py-3">
          {categorias.map((nome) => {
            const Icone = ICONES_CATEGORIA[nome] ?? UtensilsCrossed;
            const ativa = nome === categoria;
            return (
              <button
                key={nome}
                onClick={() => aoMudarCategoria(nome)}
                className={`flex min-h-13 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-base font-bold transition-colors ${
                  ativa
                    ? 'bg-carvao-profundo text-white'
                    : 'bg-fundo text-carvao'
                }`}
              >
                <Icone size={22} strokeWidth={2.25} />
                {nome}
              </button>
            );
          })}
        </div>

        <ul className="space-y-2.5">
          {visiveis.map((produto) => {
            const qtd = qtdPorProduto[produto.id] || 0;
            return (
            <li key={produto.id}>
              <button
                onClick={() => acoes.adicionarProduto(produto)}
                className={`flex min-h-20 w-full items-center justify-between gap-4 rounded-2xl py-3 pl-5 pr-3 text-left transition-colors ${qtd > 0 ? 'bg-ouro' : 'bg-fundo active:bg-creme-escuro'}`}
              >
                <span className="min-w-0">
                  <span data-nome-produto className="block text-base font-bold leading-tight">{produto.nome}</span>
                  <span className="mt-0.5 block text-base font-semibold">{moeda(produto.preco)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  {qtd > 0 && <span className="font-display text-3xl leading-none tabular-nums">{qtd}</span>}
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-rico-red text-white">
                    <Plus size={26} strokeWidth={2.7} aria-hidden="true" />
                  </span>
                </span>
              </button>
            </li>
            );
          })}
          {visiveis.length === 0 && (
            <li className="rounded-2xl bg-fundo px-4 py-8 text-center text-base font-semibold text-carvao-suave">
              Nenhum item encontrado.
            </li>
          )}
        </ul>
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-carvao-profundo px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 text-white">
        <div className="mx-auto max-w-md">
          <button
            type="button"
            onClick={() => linhas.length > 0 && setComandaAberta(true)}
            disabled={linhas.length === 0}
            className="mb-1.5 flex min-h-12 w-full items-center justify-between gap-2 rounded-full px-3 text-left disabled:cursor-default"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShoppingCart size={18} className="shrink-0 text-ouro" />
              {totalItens > 0
                ? `${plural(totalItens, 'item', 'itens')}, revisar`
                : 'Comanda vazia'}
            </span>
            <span className="flex shrink-0 items-center gap-1 font-display text-xl text-ouro tabular-nums">
              {moeda(total)}
              {linhas.length > 0 && <ChevronRight size={20} aria-hidden="true" />}
            </span>
          </button>
          <button
            onClick={acoes.enviarPedido}
            disabled={linhas.length === 0 || enviando}
            className="flex min-h-[68px] w-full items-center justify-center gap-2.5 rounded-full bg-rico-red text-xl font-bold text-white transition-colors active:bg-vinho-profundo disabled:cursor-not-allowed disabled:bg-white/12 disabled:text-white/85"
          >
            {enviando ? (
              <>
                <Loader2 size={23} className="animate-spin" /> Enviando
              </>
            ) : (
              <>
                <Send size={22} />
                Enviar pedido
              </>
            )}
          </button>
        </div>
      </footer>

      <ComandaSheet
        aberta={comandaAberta}
        fechar={() => setComandaAberta(false)}
        linhas={linhas}
        total={total}
        totalItens={totalItens}
        acoes={acoes}
      />
    </>
  );
}

function ComandaSheet({ aberta, fechar, linhas, total, totalItens, acoes }) {
  if (!aberta) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/45" role="dialog" aria-modal="true">
      <button className="absolute inset-0 h-full w-full cursor-default" onClick={fechar} aria-label="Fechar comanda" />
      <section className="relative max-h-[82dvh] w-full rounded-t-3xl bg-rico-light text-carvao shadow-media">
        <header className="sticky top-0 z-10 rounded-t-3xl bg-white px-4 pb-2 pt-4">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <div>
              <p className="text-rotulo font-semibold text-carvao-suave">
                Comanda
              </p>
              <h2 className="font-display text-2xl text-carvao">
                {plural(totalItens, 'item', 'itens')}, {moeda(total)}
              </h2>
            </div>
            <button
              onClick={fechar}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-fundo text-carvao"
              aria-label="Fechar"
            >
              <X size={24} />
            </button>
          </div>
        </header>

        <div className="mx-auto max-h-[64dvh] max-w-md overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <ul className="space-y-3">
            {linhas.map((linha, i) => (
              <li key={`${linha.produto.id}-${i}`} className="rounded-2xl bg-fundo p-4">
                <div className="flex items-center justify-between gap-3">
                  <p data-nome-produto className="min-w-0 flex-1 text-base font-bold text-carvao">{linha.produto.nome}</p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => acoes.mudarQuantidade(i, -1)}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-carvao"
                      aria-label="Diminuir"
                    >
                      {linha.quantidade === 1 ? <Trash2 size={20} /> : <Minus size={20} />}
                    </button>
                    <span className="w-9 text-center font-display text-2xl tabular-nums">{linha.quantidade}</span>
                    <button
                      onClick={() => acoes.mudarQuantidade(i, 1)}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-rico-red text-white"
                      aria-label="Aumentar"
                    >
                      <Plus size={20} />
                    </button>
                  </div>
                </div>

                <label className="mt-3 block">
                  <span className="sr-only">Observação</span>
                  <input
                    type="text"
                    value={linha.observacao}
                    onChange={(e) => acoes.mudarObservacao(i, e.target.value)}
                    placeholder="Observação: sem cebola, bem passado..."
                    maxLength={120}
                    className="min-h-12 w-full rounded-xl bg-white px-4 text-base text-carvao outline-none ring-inset focus:ring-2 focus:ring-rico-red"
                  />
                </label>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-carvao-suave">Subtotal</span>
                  <span className="text-base font-extrabold text-rico-red">
                    {moeda(linha.produto.preco * linha.quantidade)}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <button
            onClick={fechar}
            className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-carvao-profundo text-base font-bold text-white"
          >
            <CheckCircle2 size={21} /> Continuar lançando
          </button>
        </div>
      </section>
    </div>
  );
}

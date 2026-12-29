import { useEffect, useRef, useState } from 'react';
import {
  Plus, Minus, Trash2, ShoppingBag, Loader2, CheckCircle2, Clock, Ban, ClipboardList, User,
} from 'lucide-react';
import { api, moeda } from '../lib/api';
import { dataLoja } from '../lib/datas';
import CampoBase from '../ui/Campo';
import { plural } from '../lib/plural';
import { agruparPorPreco, agruparTamanhos, agruparBebidas, primeiroNome, saudacao } from '../lib/cardapioCliente';
import LogoOficial from './LogoOficial';

/*
 * Partes do cardápio online (/cardapio): topo, abertura com a logo oficial, seções
 * do cardápio (estilo em pages/pedir.css), sacola, "Meus pedidos", perfil. A página Pedir.jsx orquestra; aqui
 * ficam os blocos de tela.
 */

const SITUACAO = {
  pendente: { texto: 'Recebido! Esperando a loja confirmar', cor: 'amber' },
  aberto: { texto: 'Confirmado! Seu pedido está em preparo', cor: 'sky' },
  em_preparo: { texto: 'Seu pedido está em preparo', cor: 'sky' },
  pago: { texto: 'Pedido concluído. Obrigado!', cor: 'emerald' },
  cancelado: { texto: 'Pedido recusado/cancelado pela loja', cor: 'red' },
};

export function situacaoDe(status, tipo) {
  if (status === 'entregue') {
    return { texto: tipo === 'DELIVERY' ? 'Saiu para entrega!' : 'Pronto para retirada!', cor: 'emerald' };
  }
  return SITUACAO[status] ?? { texto: 'Acompanhando seu pedido…', cor: 'amber' };
}

export const VISUAL_SIT = {
  amber: { bg: 'bg-atencao-fundo', tx: 'text-atencao', Icone: Clock },
  sky: { bg: 'bg-creme-escuro', tx: 'text-carvao', Icone: Loader2 },
  emerald: { bg: 'bg-ok-fundo', tx: 'text-ok', Icone: CheckCircle2 },
  red: { bg: 'bg-erro-fundo', tx: 'text-erro', Icone: Ban },
};

// "Ter a Sáb, 17:00 às 02:00" -> "02:00" (o servidor manda o horário pronto;
// aqui só se extrai o fechamento para o status "aberto até").
export function horaFechamento(horario) {
  const m = /(\d{1,2}:\d{2})\s*às\s*(\d{1,2}:\d{2})\s*$/.exec(horario || '');
  return m ? m[2] : null;
}

const linkMapa = (endereco) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;

const NAV = [
  { id: 'cardapio', rotulo: 'Cardápio', Icone: ShoppingBag },
  { id: 'pedidos', rotulo: 'Meus pedidos', curto: 'Pedidos', Icone: ClipboardList },
  { id: 'perfil', rotulo: 'Perfil', Icone: User },
];

/* ---------------- topo e abertura ---------------- */

export function statusLoja(loja) {
  if (loja.aberto !== false) {
    const fecha = horaFechamento(loja.horario);
    return `Aberto agora${fecha ? `, até ${fecha}` : ''}`;
  }
  return `Fechado agora${loja.proximaAbertura ? `, abre ${loja.proximaAbertura}` : ''}`;
}

export function TopoLoja({ loja, vista, setVista, qtdPedidos, categorias = [], ativa, aoIr, marcaOculta, sacola, aoAbrirSacola }) {
  if (!loja) return null;
  return (
    <header className="pedir-topo escuro">
      <div className="pedir-topo-linha">
        <button
          type="button"
          className={`pedir-marca ${marcaOculta ? 'oculta' : ''}`}
          onClick={() => {
            setVista('cardapio');
            window.scrollTo(0, 0);
          }}
          aria-label="Espetinho do Rico, início"
        >
          <LogoOficial />
        </button>
        <p className="pedir-status" role="status">{statusLoja(loja)}</p>
        {categorias.length > 0 && (
          <nav className="pedir-cats sem-barra" aria-label="Categorias">
            {categorias.map((nome) => (
              <button
                key={nome}
                type="button"
                onClick={() => aoIr(nome)}
                aria-current={nome === ativa ? 'true' : undefined}
              >
                {nome}
              </button>
            ))}
          </nav>
        )}
        <nav className="pedir-links" style={categorias.length ? undefined : { marginLeft: 'auto' }} aria-label="Sua conta">
          {NAV.filter((n) => n.id !== vista).map(({ id, rotulo }) => (
            <button key={id} type="button" onClick={() => setVista(id)}>
              {rotulo}
              {id === 'pedidos' && qtdPedidos > 0 && ` (${qtdPedidos})`}
            </button>
          ))}
        </nav>
        {aoAbrirSacola && (
          <button type="button" className="pedir-sacola" onClick={aoAbrirSacola}>
            {sacola.itens ? (
              <>
                {plural(sacola.itens, 'item', 'itens')}
                <span className="hidden lg:inline">, {moeda(sacola.subtotal)}</span>
              </>
            ) : (
              'Sacola'
            )}
          </button>
        )}
      </div>
    </header>
  );
}

const resumoItens = (itens) => itens.map((i) => `${i.quantidade}× ${i.nome}`).join(', ');

export function AberturaLoja({ loja, nome, ultimo, aoEscolher, aoRepetir, logoRef }) {
  const aberta = loja.aberto !== false;
  const bairros = loja.bairros ?? [];
  const pausado = loja.delivery === false;
  const apelido = primeiroNome(nome);
  const entrega = pausado
    ? 'Pausado hoje'
    : bairros.length
      ? `Desde ${moeda(Math.min(...bairros.map((b) => b.taxa)))}`
      : 'Taxa combinada na hora';
  let texto = 'A brasa está acesa. Escolha seu espetinho e receba em casa, ou venha buscar quentinho.';
  if (!aberta) {
    texto = loja.proximaAbertura
      ? `Abrimos ${loja.proximaAbertura}. Escolha com calma: seu pedido fica agendado.`
      : 'Veja o cardápio e volte no nosso horário para pedir.';
  } else if (pausado) {
    texto = 'A brasa está acesa. Hoje estamos só com retirada: peça por aqui e venha buscar quentinho.';
  }
  return (
    <section className="pedir-abertura escuro" aria-label="Boas-vindas">
      <div className="pedir-placa" ref={logoRef}>
        <LogoOficial alt="Espetinho do Rico" />
      </div>
        <div className="pedir-boas">
          <h1>
            <span>{saudacao()}{apelido && `, ${apelido}`}!</span>{' '}
            <span>{aberta ? 'Puxe uma cadeira.' : loja.proximaAbertura ? 'Já, já a gente abre.' : 'Estamos fechados.'}</span>
          </h1>
          <p>{texto}</p>
        </div>
        <div className="pedir-jeito">
          {ultimo?.itens?.length > 0 && (
            <button type="button" className="de-novo" onClick={() => aoRepetir(ultimo)}>
              <b>Pedir de novo</b>
              <span>{resumoItens(ultimo.itens)}</span>
            </button>
          )}
          <button type="button" onClick={() => aoEscolher('DELIVERY')} disabled={pausado}>
            <b>Receber em casa</b>
            <span>{entrega}</span>
          </button>
          <button type="button" onClick={() => aoEscolher('BALCAO')}>
            <b>Buscar na loja</b>
            <span>Retirada grátis</span>
          </button>
        </div>
    </section>
  );
}

export function RodapeLoja({ loja }) {
  return (
    <footer className="pedir-pe escuro">
      <div className="pedir-pe-grade">
        <div>
          <h2>Venha comer aqui</h2>
          {loja.endereco && <p>{loja.endereco}</p>}
          {loja.horario && <p>{loja.horario}</p>}
          <div className="pedir-pe-acoes">
            {loja.endereco && (
              <a href={linkMapa(loja.endereco)} target="_blank" rel="noopener noreferrer">Abrir no mapa</a>
            )}
            {loja.whatsapp && (
              <a href={`https://wa.me/${loja.whatsapp}`} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>
            )}
          </div>
        </div>
        <LogoOficial />
      </div>
    </footer>
  );
}

/* ---------------- navegação inferior (celular) ---------------- */

export function BottomNav({ vista, setVista, qtdPedidos }) {
  return (
    <nav
      aria-label="Navegação do cardápio"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-rico-wood/30 bg-creme pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {NAV.map(({ id, rotulo, curto, Icone }) => (
        <button
          key={id}
          type="button"
          onClick={() => setVista(id)}
          aria-current={vista === id ? 'page' : undefined}
          className={`relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${
            vista === id ? 'text-rico-red' : 'text-carvao-suave'
          }`}
        >
          <Icone size={22} strokeWidth={vista === id ? 2.4 : 2} aria-hidden="true" />
          {curto ?? rotulo}
          {id === 'pedidos' && qtdPedidos > 0 && (
            <span className="absolute left-1/2 top-1.5 ml-2 grid h-5 min-w-5 place-items-center rounded-full bg-rico-red px-1 text-xs font-bold text-white">
              {qtdPedidos}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

/* ---------------- produto e quantidade ---------------- */

// Controle "− 2 +" na própria linha. Com 1, o "−" vira lixeira.
export function Stepper({ quantidade, aoMenos, aoMais, nome, maisRef }) {
  return (
    <div className="flex h-11 shrink-0 items-center rounded-lg bg-creme-escuro">
      <button
        type="button"
        onClick={aoMenos}
        aria-label={quantidade === 1 ? `Tirar ${nome} da sacola` : `Diminuir ${nome}`}
        className="grid h-11 w-11 place-items-center rounded-lg text-carvao transition-colors hover:bg-carvao/6"
      >
        {quantidade === 1 ? <Trash2 size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      </button>
      <span className="w-7 text-center text-base font-bold tabular-nums" aria-live="polite">
        {quantidade}
      </span>
      <button
        type="button"
        ref={maisRef}
        onClick={aoMais}
        aria-label={`Mais um ${nome}`}
        className="grid h-11 w-11 place-items-center rounded-lg bg-rico-red text-white transition-colors hover:bg-vinho-profundo"
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

// "+" que vira "− 1 +" na própria linha do cardápio.
function QtdCardapio({ produto, quantidade, aoAdicionar, aoRemover }) {
  // O "+" vira o controle "− 1 +" (e volta) ao mudar a quantidade: o botão
  // focado some e o foco cairia na página. Leva o foco para o botão
  // equivalente, só quando ele de fato se perdeu (teclado e leitor de tela).
  const adicionarRef = useRef(null);
  const maisRef = useRef(null);
  const anterior = useRef(quantidade);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = quantidade;
    const perdido = document.activeElement === document.body || document.activeElement == null;
    if (!perdido) return;
    if (antes === 0 && quantidade > 0) maisRef.current?.focus();
    else if (antes > 0 && quantidade === 0) adicionarRef.current?.focus();
  }, [quantidade]);

  if (!quantidade) {
    return (
      <div className="pedir-qtd">
        <button type="button" key="add" ref={adicionarRef} onClick={aoAdicionar} aria-label={`Adicionar ${produto.nome}`}>
          <Plus size={22} strokeWidth={3} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <div className="pedir-qtd">
      <button
        type="button"
        key="menos"
        onClick={aoRemover}
        aria-label={quantidade === 1 ? `Tirar ${produto.nome} da sacola` : `Diminuir ${produto.nome}`}
      >
        <Minus size={22} strokeWidth={3} aria-hidden="true" />
      </button>
      <span key={`q${quantidade}`} aria-live="polite">{quantidade}</span>
      <button type="button" key="mais" ref={maisRef} onClick={aoAdicionar} aria-label={`Mais um ${produto.nome}`}>
        <Plus size={22} strokeWidth={3} aria-hidden="true" />
      </button>
    </div>
  );
}

export function LinhaProduto({ produto, quantidade, aoAdicionar, aoRemover, sozinho = false }) {
  return (
    <li className={`pedir-item ${quantidade > 0 ? 'na-sacola' : ''} ${sozinho ? 'sozinho' : ''}`}>
      {/* Só aparece com foto oficial cadastrada; sem ela, a linha é texto. */}
      {produto.imagem && <img src={produto.imagem} alt="" width="68" height="68" loading="lazy" />}
      <h3 data-nome-produto className="nome">{produto.nome}</h3>
      <QtdCardapio produto={produto} quantidade={quantidade} aoAdicionar={aoAdicionar} aoRemover={aoRemover} />
    </li>
  );
}

function Preco({ centavos }) {
  const cent = centavos % 100;
  return (
    <p className="pedir-preco" aria-label={moeda(centavos)}>
      <span aria-hidden="true">
        <small>R$</small>
        {Math.floor(centavos / 100)}
        {cent > 0 && <sup>,{String(cent).padStart(2, '0')}</sup>}
      </span>
    </p>
  );
}

export function SecaoPorPreco({ itens, qtd, adicionar, remover }) {
  return agruparPorPreco(itens).map((g) => (
    <div key={g.preco} className="pedir-faixa">
      <Preco centavos={g.preco} />
      <ul className="pedir-grade">
        {g.itens.map((p) => (
          <LinhaProduto
            key={p.id}
            produto={p}
            quantidade={qtd[p.id] || 0}
            aoAdicionar={() => adicionar(p)}
            aoRemover={() => remover(p.id)}
            sozinho={g.itens.length === 1}
          />
        ))}
      </ul>
    </div>
  ));
}

export function SecaoTamanhos({ itens, qtd, adicionar }) {
  return (
    <ul className="pedir-pratos">
      {agruparTamanhos(itens).map((g) => (
        <li key={g.nome}>
          <h3 data-nome-produto>{g.nome}</h3>
          <div className="pedir-tam">
            {g.opcoes.map(({ tamanho, produto }) => {
              const n = qtd[produto.id] || 0;
              return (
                <button
                  key={produto.id}
                  type="button"
                  className={n ? 'na-sacola' : ''}
                  onClick={() => adicionar(produto)}
                  aria-label={`Adicionar ${produto.nome}, ${moeda(produto.preco)}${n ? `. Na sacola: ${n}` : ''}`}
                >
                  {tamanho && <b>{tamanho} </b>}
                  {moeda(produto.preco)}
                  {n > 0 && ` × ${n}`}
                </button>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SecaoBebidas({ itens, qtd, adicionar, remover }) {
  return (
    <div className="pedir-bebidas">
      {agruparBebidas(itens).map((g) => (
        <div key={g.nome}>
          <h3>{g.nome}</h3>
          <ul>
            {g.itens.map((p) => (
              <li key={p.id}>
                <span data-nome-produto className="nome">{p.nome}</span>
                <b>{moeda(p.preco)}</b>
                <QtdCardapio
                  produto={p}
                  quantidade={qtd[p.id] || 0}
                  aoAdicionar={() => adicionar(p)}
                  aoRemover={() => remover(p.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ---------------- acompanhar o pedido ---------------- */

export function PassosPedido({ status, tipo }) {
  if (status === 'cancelado') return null;
  const passos = ['Pedido enviado', 'Na brasa', tipo === 'DELIVERY' ? 'Saiu para entrega' : 'Pronto para buscar'];
  const feitos = { aberto: 2, em_preparo: 2, entregue: 3, pago: 3 }[status] ?? 1;
  return (
    <ol className="pedir-passos">
      {passos.map((t, i) => (
        <li key={t} className={i < feitos ? 'feito' : ''} aria-current={i === feitos - 1 ? 'step' : undefined}>
          {t}
        </li>
      ))}
    </ol>
  );
}

// Enquanto carrega: a logo, no lugar onde ela vai ficar.
export function EsqueletoCardapio() {
  return (
    <div className="pedir" aria-busy="true" aria-label="Carregando o cardápio">
      <div className="pedir-topo"><div className="pedir-topo-linha" /></div>
      <div className="pedir-abertura min-h-dvh">
        <div className="pedir-placa"><LogoOficial /></div>
      </div>
    </div>
  );
}

/* ---------------- sacola ---------------- */

export function ItensSacola({ linhas, mudarQtd, mudarObs }) {
  return (
    <ul className="divide-y divide-creme-escuro">
      {linhas.map((l, i) => (
        <li key={`${l.produto.id}-${i}`} className="py-3 first:pt-0">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p data-nome-produto className="line-clamp-2 text-sm font-semibold leading-snug text-carvao">
                {l.produto.nome}
              </p>
              <p className="text-rotulo font-medium text-carvao-suave tabular-nums">
                {moeda(l.produto.preco * l.quantidade)}
              </p>
            </div>
            <Stepper
              quantidade={l.quantidade}
              aoMenos={() => mudarQtd(i, -1)}
              aoMais={() => mudarQtd(i, 1)}
              nome={l.produto.nome}
            />
          </div>
          <label className="sr-only" htmlFor={`obs-${l.produto.id}-${i}`}>
            Observação para {l.produto.nome}
          </label>
          <input
            id={`obs-${l.produto.id}-${i}`}
            value={l.observacao}
            onChange={(e) => mudarObs(i, e.target.value)}
            placeholder="Observação: sem cebola, bem passado…"
            maxLength={120}
            className="mt-2 min-h-11 w-full rounded-lg bg-white px-3 text-base lg:text-sm text-carvao outline-none ring-1 ring-inset ring-rico-wood/45 focus:ring-2 focus:ring-rico-red"
          />
        </li>
      ))}
    </ul>
  );
}

// Itens / entrega / total, sempre com algarismos tabulares
export function ResumoValores({ subtotal, taxa, rotuloEntrega, total, escuro = false }) {
  const tom = escuro ? 'text-rico-light/75' : 'text-carvao-suave';
  return (
    <dl className="space-y-1.5 text-sm tabular-nums">
      <div className={`flex justify-between gap-3 ${tom}`}>
        <dt>Itens</dt>
        <dd>{moeda(subtotal)}</dd>
      </div>
      {rotuloEntrega !== null && (
        <div className={`flex justify-between gap-3 ${tom}`}>
          <dt>Entrega</dt>
          <dd>{taxa > 0 ? moeda(taxa) : rotuloEntrega}</dd>
        </div>
      )}
      <div className={`flex justify-between gap-3 pt-1.5 text-lg font-bold ${escuro ? 'text-white' : 'text-carvao'}`}>
        <dt>Total</dt>
        <dd>{moeda(total)}</dd>
      </div>
    </dl>
  );
}

// Celular: uma barra só. "3 · Ver sacola · R$ 24,00"
export function BarraSacola({ totalItens, subtotal, aoAbrir }) {
  return (
    <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+76px)] z-30 lg:hidden">
      <button
        type="button"
        onClick={aoAbrir}
        className="flex h-[58px] w-full items-center gap-3 rounded-full bg-carvao px-6 text-white shadow-media transition-transform active:scale-[0.99]"
        aria-label={`Ver sacola: ${plural(totalItens, 'item', 'itens')}, ${moeda(subtotal)}`}
      >
        <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-white/18 px-1.5 text-sm font-bold tabular-nums">
          {totalItens}
        </span>
        <span className="flex-1 text-left text-base font-bold">Ver sacola</span>
        <span className="text-base font-bold tabular-nums">{moeda(subtotal)}</span>
      </button>
    </div>
  );
}

/* ---------------- meus pedidos e perfil ---------------- */

export function MeusPedidos({ lista, onIrAoCardapio, aoRepetir }) {
  const [mapa, setMapa] = useState({});
  useEffect(() => {
    if (lista.length === 0) return undefined;
    let vivo = true;
    const buscar = async () => {
      // Pedido salvo antes do código de acompanhamento não tem como ser
      // consultado (a rota por ID saiu): fica na lista, sem status ao vivo.
      const comCodigo = lista.slice(0, 15).filter((p) => p.codigo);
      const res = await Promise.all(
        comCodigo.map((p) => api.publico.acompanhar(p.codigo).then((s) => [p.id, s]).catch(() => [p.id, null]))
      );
      if (vivo) setMapa(Object.fromEntries(res));
    };
    buscar();
    const t = setInterval(buscar, 20000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [lista]);

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
      <h2 className="mb-4 font-display text-2xl text-carvao">Meus pedidos</h2>
      {lista.length === 0 ? (
        <div className="rounded-2xl border border-rico-wood/30 bg-white p-8 text-center">
          <ClipboardList size={32} className="mx-auto text-carvao-suave" aria-hidden="true" />
          <p className="mt-3 text-sm text-carvao-suave">Você ainda não fez pedidos por aqui.</p>
          <button
            type="button"
            onClick={onIrAoCardapio}
            className="mt-4 min-h-11 rounded-lg bg-rico-red px-5 text-sm font-semibold text-white hover:bg-vinho-profundo"
          >
            Ver cardápio
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-creme-escuro overflow-hidden rounded-2xl border border-rico-wood/30 bg-white">
          {lista.map((p) => {
            const st = mapa[p.id];
            const s = st ? situacaoDe(st.status, st.tipo) : null;
            const vis = s ? VISUAL_SIT[s.cor] : VISUAL_SIT.amber;
            return (
              <li key={p.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-carvao">Pedido #{p.id}</p>
                  <span className="text-rotulo text-carvao-suave">{dataLoja(p.criadoEm)}</span>
                </div>
                <p className="text-sm text-carvao-suave tabular-nums">
                  {p.tipo === 'DELIVERY' ? 'Entrega' : 'Retirada'} · {moeda(p.total)}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${vis.bg} ${vis.tx}`}>
                    <vis.Icone size={14} aria-hidden="true" className={s?.cor === 'sky' ? 'animate-spin' : ''} />
                  </span>
                  <span className="text-sm font-semibold text-carvao">
                    {s ? s.texto : p.codigo ? 'Atualizando…' : 'Status indisponível (pedido antigo)'}
                  </span>
                </div>
                {p.itens?.length > 0 && <p className="mt-2 text-sm text-carvao">{resumoItens(p.itens)}</p>}
                {aoRepetir && p.itens?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => aoRepetir(p)}
                    className="mt-3 min-h-11 rounded-full bg-rico-red px-5 text-sm font-semibold text-white hover:bg-vinho-profundo"
                  >
                    Pedir de novo
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

export function Perfil({ form, set, aoSalvar }) {
  return (
    <main className="mx-auto w-full max-w-[480px] px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
      <h2 className="font-display text-2xl text-carvao">Seu perfil</h2>
      <p className="mt-1 text-sm text-carvao-suave">
        Salve seus dados para agilizar os próximos pedidos. Fica só neste aparelho.
      </p>
      <div className="mt-5 space-y-4">
        <Campo rotulo="Nome" valor={form.nome} aoMudar={(v) => set('nome', v)} placeholder="Seu nome" autoComplete="name" />
        <Campo
          rotulo="WhatsApp"
          valor={form.telefone}
          aoMudar={(v) => set('telefone', v)}
          placeholder="(88) 9 0000-0000"
          inputMode="tel"
          type="tel"
          autoComplete="tel"
        />
        <Campo
          rotulo="Endereço (entrega)"
          valor={form.endereco}
          aoMudar={(v) => set('endereco', v)}
          placeholder="Rua, número, referência"
          autoComplete="street-address"
          textarea
        />
      </div>
      <button
        type="button"
        onClick={aoSalvar}
        className="mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-lg bg-rico-red text-base font-semibold text-white hover:bg-vinho-profundo"
      >
        <CheckCircle2 size={18} aria-hidden="true" /> Salvar
      </button>
    </main>
  );
}

export function Campo({ rotulo, valor, aoMudar, placeholder, inputMode, textarea, ...resto }) {
  return (
    <CampoBase
      rotulo={rotulo}
      como={textarea ? 'textarea' : 'input'}
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      placeholder={placeholder}
      inputMode={inputMode}
      maxLength={textarea ? 200 : 80}
      {...resto}
    />
  );
}

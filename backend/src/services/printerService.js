const fs = require('fs/promises');
const path = require('path');
const { ThermalPrinter, PrinterTypes } = require('node-thermal-printer');
const logger = require('../lib/logger');
const impressaoService = require('./impressaoService');
const {
  LARGURA, ALTA, GRANDE,
  semComandos, paragrafo, centro, tarja, valor, item, risco, espaco,
} = require('./cupomLayout');

/*
 * PrinterService — cupom de produção em impressora térmica 80mm.
 *
 * Fluxo: tenta a térmica (interface configurável via PRINTER_INTERFACE);
 * se não detectada, fallback automático gera um .txt na raiz do backend
 * com o mesmo texto do papel. Tamanhos de letra e tarjas: cupomLayout.js.
 *
 * Nada aqui trava o Event Loop: toda I/O é assíncrona, a detecção da
 * impressora tem tempo-limite, e o disparo é agendado fora do ciclo
 * request/response (setImmediate + promessa não aguardada).
 */

const MARCADOR_LOGO = '[[LOGO]]'; // o agente troca por logo.png (precisa bater com agente.cjs)
const TEMPO_LIMITE_MS = 2000;
const PASTA_CUPONS = path.join(__dirname, '..', '..', 'cupons');
const INTERFACE_IMPRESSORA = process.env.PRINTER_INTERFACE || 'printer:POS80';

// 'local' (padrão): imprime direto na máquina (desktop Electron/LAN).
// 'queue': enfileira o cupom para o agente da loja imprimir (modo nuvem/VPS).
const MODO_IMPRESSAO = process.env.PRINT_MODE === 'queue' ? 'queue' : 'local';

/* ---------- textos ---------- */

function moeda(centavos) {
  return `R$ ${(Number(centavos) / 100).toFixed(2).replace('.', ',')}`;
}

/*
 * Identidade da loja. O nome não entra nos cupons: quem o mostra é a logo (no
 * modo nuvem, desenhada pelo agente) ou o comNome() quando não há logo.
 */
const LOJA = {
  nome: 'ESPETINHO DO RICO',
  endereco: ['Rua Adolfo Francisco da Rocha, 608', 'Bairro Juazeiro - Jaguaruana/CE'],
  telefone: '', // ex.: 'WhatsApp (88) 9 0000-0000' — só imprime se preenchido
  rodape: ['Obrigado pela preferência!', 'Volte sempre, o Rico te espera!'],
};

function enderecoLoja() {
  return [...LOJA.endereco, LOJA.telefone].filter(Boolean).flatMap((l) => centro(l));
}

function rodapeLoja() {
  const [obrigado, ...resto] = LOJA.rodape;
  return [espaco(), ...centro(obrigado, { negrito: true }), ...resto.flatMap((l) => centro(l))];
}

// Servidor roda em UTC; o cupom mostra a hora da loja: "29/12/2026 19:14"
function formatarDataHora(data) {
  return new Date(data ?? Date.now())
    .toLocaleString('pt-BR', {
      timeZone: 'America/Fortaleza',
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
    .replace(',', '');
}

const doisDigitos = (n) => String(n).padStart(2, '0');

/**
 * Comanda. Quem lê é a chapa, de longe e com pressa: destino na tarja, itens e
 * observação na letra grande. Endereço e agradecimento da loja só saem quando
 * o papel vai junto com a comida (entrega e retirada).
 */
function montarLinhasCupom(pedido) {
  const tipo = pedido.tipo ?? 'MESA';
  const linhas = [espaco()];

  if (tipo === 'DELIVERY') linhas.push(...tarja('ENTREGA'));
  else if (tipo === 'BALCAO') linhas.push(...tarja(pedido.pagoAntecipado ? 'BALCÃO - PAGO' : 'RETIRADA'));
  else linhas.push(...tarja(`MESA ${doisDigitos(pedido.mesa?.numero ?? pedido.mesaId)}`));

  linhas.push(espaco());
  linhas.push(...valor(`Pedido #${pedido.id}`, formatarDataHora(pedido.criadoEm), { tamanho: ALTA, negrito: true }));
  if (pedido.origem === 'online') linhas.push(...paragrafo('Pedido online', { tamanho: ALTA }));
  else if (pedido.criadoPor) linhas.push(...paragrafo(`Garçom: ${pedido.criadoPor}`, { tamanho: ALTA }));
  if (pedido.agendadoPara) linhas.push(...paragrafo(`Agendado: ${pedido.agendadoPara}`, { tamanho: GRANDE, negrito: true }));

  if (tipo === 'DELIVERY' || (tipo === 'BALCAO' && !pedido.pagoAntecipado)) {
    linhas.push(risco());
    linhas.push(...paragrafo(pedido.clienteNome || 'Cliente sem nome', { tamanho: GRANDE, negrito: true }));
    if (pedido.clienteTelefone) linhas.push(...paragrafo(`Fone: ${pedido.clienteTelefone}`, { tamanho: ALTA }));
    if (tipo === 'DELIVERY') linhas.push(...paragrafo(pedido.clienteEndereco || 'Sem endereço', { tamanho: ALTA, negrito: true }));
  }

  linhas.push(risco(), espaco());
  for (const [n, i] of (pedido.itens ?? []).entries()) {
    if (n > 0) linhas.push(espaco());
    linhas.push(...item(i.quantidade, i.produto?.nome ?? `Produto ${i.produtoId}`, { tamanho: GRANDE, negrito: true }));
    if (i.observacao) linhas.push(...tarja(i.observacao.toUpperCase(), { tamanho: GRANDE }));
  }
  linhas.push(risco(), espaco());

  if (pedido.taxaEntrega > 0) {
    linhas.push(...valor('Itens', moeda(pedido.total - pedido.taxaEntrega)));
    linhas.push(...valor('Taxa de entrega', moeda(pedido.taxaEntrega)));
  }
  linhas.push(...valor('TOTAL', moeda(pedido.total), { tamanho: GRANDE, negrito: true }));
  if (pedido.pagamentoPretendido) {
    const rotuloPg =
      { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' }[pedido.pagamentoPretendido] ??
      pedido.pagamentoPretendido;
    linhas.push(...valor('Pagamento', rotuloPg, { tamanho: ALTA }));
    if (pedido.pagamentoPretendido === 'dinheiro' && pedido.trocoPara > 0) {
      linhas.push(...valor('Troco para', moeda(pedido.trocoPara), { tamanho: ALTA, negrito: true }));
    }
  }
  if (tipo === 'DELIVERY' || pedido.origem === 'online') {
    linhas.push(...rodapeLoja(), ...enderecoLoja());
  }
  return linhas;
}

/**
 * Pré-conta (conferência) da mesa: todos os consumos, taxa e total.
 * Impressão disparada pelo garçom ao "Fechar Conta" — não é documento fiscal.
 * Quem lê é o cliente, muitas vezes sem óculos e com pouca luz.
 */
function montarLinhasPreConta({ mesa, comandas, subtotal, taxa, totalDevido, pago, saldoDevedor }) {
  const linhas = [...enderecoLoja(), espaco()];
  linhas.push(...tarja(`MESA ${doisDigitos(mesa.numero)}`), espaco());
  linhas.push(...valor('Pré-conta', formatarDataHora(), { tamanho: ALTA, negrito: true }));
  linhas.push(risco(), espaco());

  // Agrupa o mesmo produto de comandas diferentes ("3 cervejas no início +
  // 2 depois" viram "5x Cerveja"): o cliente confere a conta de uma olhada,
  // sem caçar o mesmo item espalhado pelo cupom. Preço diferente (reajuste no
  // meio do consumo) não mistura — o valor congelado de cada venda é sagrado.
  const grupos = new Map();
  for (const comanda of comandas) {
    for (const i of comanda.itens) {
      const nome = i.produto?.nome ?? `Produto ${i.produtoId}`;
      const chave = `${nome}|${i.precoUnitario}`;
      const grupo = grupos.get(chave) ?? { nome, precoUnitario: i.precoUnitario, quantidade: 0 };
      grupo.quantidade += i.quantidade;
      grupos.set(chave, grupo);
    }
  }
  for (const g of grupos.values()) {
    linhas.push(...valor(`${g.quantidade}x ${g.nome}`, moeda(g.precoUnitario * g.quantidade), { tamanho: ALTA }));
    if (g.quantidade > 1) linhas.push(...paragrafo(`${moeda(g.precoUnitario)} cada`, { recuo: 3 }));
  }

  linhas.push(risco(), espaco());
  linhas.push(...valor('Subtotal', moeda(subtotal), { tamanho: ALTA }));
  if (taxa > 0) linhas.push(...valor('Taxa de serviço 10%', moeda(taxa), { tamanho: ALTA }));
  if (pago > 0) linhas.push(...valor('Já pago', `- ${moeda(pago)}`, { tamanho: ALTA }));
  linhas.push(espaco());
  linhas.push(...valor(pago > 0 ? 'FALTA' : 'TOTAL', moeda(pago > 0 ? saldoDevedor : totalDevido), { tamanho: GRANDE, negrito: true }));
  linhas.push(espaco(), ...centro('Pagamento somente no caixa', { tamanho: ALTA, negrito: true }));
  linhas.push(...rodapeLoja(), espaco(), ...centro('Conferência. Não é documento fiscal.'));
  return linhas;
}

/* ---------- saídas ---------- */

function comTempoLimite(promessa, ms, mensagem) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(mensagem)), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

async function imprimirNaTermica(linhas) {
  const impressora = new ThermalPrinter({
    type: PrinterTypes.EPSON,
    interface: INTERFACE_IMPRESSORA,
    options: { timeout: TEMPO_LIMITE_MS },
  });

  const conectada = await comTempoLimite(
    Promise.resolve(impressora.isPrinterConnected()),
    TEMPO_LIMITE_MS,
    'tempo esgotado ao detectar a impressora'
  );
  if (!conectada) throw new Error('impressora USB não detectada');

  for (const linha of linhas) {
    impressora.println(linha);
  }
  impressora.cut();
  await comTempoLimite(impressora.execute(), TEMPO_LIMITE_MS, 'tempo esgotado ao imprimir');
}

async function salvarCupomTxt(nomeArquivo, linhas) {
  await fs.mkdir(PASTA_CUPONS, { recursive: true });
  const arquivo = path.join(PASTA_CUPONS, nomeArquivo);
  await fs.writeFile(arquivo, linhas.map(semComandos).join('\n') + '\n', 'utf8');
  return arquivo;
}

/**
 * Imprime o cupom do pedido; na ausência da térmica, cai para .txt.
 * Nunca lança para o chamador.
 */
async function emitir(corpo, nomeArquivo, contexto) {
  const linhas = comNome(corpo);
  try {
    await imprimirNaTermica(linhas);
    logger.info('cupom impresso na térmica', contexto);
    return { destino: 'termica' };
  } catch (motivo) {
    try {
      const arquivo = await salvarCupomTxt(nomeArquivo, linhas);
      logger.info('térmica indisponível — cupom salvo em arquivo', {
        ...contexto,
        motivo: motivo.message,
        arquivo: path.basename(arquivo),
      });
      return { destino: 'arquivo', arquivo };
    } catch (erroArquivo) {
      logger.erro('falha total ao emitir cupom', { ...contexto, erro: erroArquivo.message });
      return { destino: 'falha' };
    }
  }
}

async function imprimirCupom(pedido) {
  return emitir(montarLinhasCupom(pedido), `cupom-pedido-${pedido.id}.txt`, {
    pedidoId: pedido.id,
  });
}

async function imprimirPreConta(conta) {
  return emitir(
    montarLinhasPreConta(conta),
    `pre-conta-mesa-${conta.mesa.numero}-${Date.now()}.txt`,
    { mesa: conta.mesa.numero }
  );
}

async function enfileirar(tipo, refId, linhas, abrirGaveta = false) {
  await impressaoService.enfileirar({ tipo, refId, conteudo: linhas.join('\n'), abrirGaveta });
}

// Impressão direta (sem agente) não tem a logo: o nome vai em letra grande.
function comNome(linhas) {
  return [...centro(LOJA.nome, { tamanho: GRANDE, negrito: true }), ...linhas];
}

// No modo nuvem o agente desenha a logo no topo (troca o marcador pela imagem).
function comLogo(linhas) {
  return [MARCADOR_LOGO, ...linhas];
}

function montarLinhasTeste() {
  return [
    espaco(),
    ...tarja('TESTE'),
    espaco(),
    ...valor('Painel do gerente', formatarDataHora(), { tamanho: ALTA, negrito: true }),
    risco(),
    espaco(),
    ...item(2, 'Letra da comanda', { tamanho: GRANDE, negrito: true }),
    ...tarja('OBSERVAÇÃO', { tamanho: GRANDE }),
    espaco(),
    ...paragrafo('Letra da conta do cliente', { tamanho: ALTA }),
    ...paragrafo('Letra pequena, do endereço'),
    risco(),
    espaco(),
    ...centro('Confira a logo, as tarjas pretas, os três tamanhos de letra e os acentos: ç, ã, é.'),
    ...rodapeLoja(),
  ];
}

// Enfileira um cupom de teste (com logo) para o agente da loja imprimir.
async function enfileirarTeste() {
  return impressaoService.enfileirar({
    tipo: 'teste',
    conteudo: comLogo(montarLinhasTeste()).join('\n'),
  });
}

// Cupom-resumo do fechamento de caixa (contagem cega + diferença).
function montarLinhasFechamento(caixa, resumo) {
  const ROTULO_FORMA = { dinheiro: 'Dinheiro', cartao: 'Cartão', pix: 'Pix' };
  const titulo = { tamanho: ALTA, negrito: true };
  const linhas = [espaco(), ...tarja('FECHAMENTO'), espaco()];
  linhas.push(...valor(`Caixa #${caixa.id}`, formatarDataHora(caixa.fechadoEm), titulo));
  linhas.push(...valor(`Aberto por ${caixa.abertoPor}`, formatarDataHora(caixa.abertoEm)));
  if (caixa.fechadoPor) linhas.push(...paragrafo(`Fechado por ${caixa.fechadoPor}`));
  linhas.push(risco(), espaco());
  linhas.push(...paragrafo('Recebido no turno', titulo));
  for (const [forma, dados] of Object.entries(resumo.porForma ?? {})) {
    linhas.push(...valor(`${ROTULO_FORMA[forma] ?? forma} (${dados.lancamentos}x)`, moeda(dados.valor)));
  }
  linhas.push(...valor('TOTAL', moeda(resumo.recebidoTotal), { tamanho: GRANDE, negrito: true }));
  linhas.push(risco(), espaco());
  linhas.push(...paragrafo('Gaveta (dinheiro)', titulo));
  linhas.push(...valor('Fundo de troco', moeda(caixa.fundoAbertura)));
  linhas.push(...valor('+ Dinheiro recebido', moeda(resumo.recebidoDinheiro)));
  if (resumo.suprimentos > 0) linhas.push(...valor('+ Suprimentos', moeda(resumo.suprimentos)));
  if (resumo.sangrias > 0) linhas.push(...valor('- Sangrias', moeda(resumo.sangrias)));
  linhas.push(...valor('= Esperado', moeda(resumo.esperadoDinheiro), { tamanho: ALTA }));
  linhas.push(...valor('Contado', moeda(resumo.valorContado), { tamanho: ALTA }));
  linhas.push(espaco());
  if (resumo.diferenca === 0) linhas.push(...tarja('CAIXA CERTO', { tamanho: GRANDE }));
  else linhas.push(...tarja(`${resumo.diferenca > 0 ? 'SOBRA' : 'FALTA'} ${moeda(Math.abs(resumo.diferenca))}`, { tamanho: GRANDE }));
  if (caixa.observacao) linhas.push(espaco(), ...paragrafo(`Obs: ${caixa.observacao}`, { tamanho: ALTA }));
  return linhas;
}

/**
 * Disparos fire-and-forget: agendados para o próximo tick, fora do caminho
 * da resposta HTTP. Em 'local' imprime direto; em 'queue' enfileira para o
 * agente da loja. A operação nunca espera (nem cai por causa) da impressão.
 */
function dispararImpressao(pedido) {
  setImmediate(() => {
    const tarefa =
      MODO_IMPRESSAO === 'queue'
        ? enfileirar('cupom', pedido.id, comLogo(montarLinhasCupom(pedido)))
        : imprimirCupom(pedido);
    tarefa.catch((erro) =>
      logger.erro('erro inesperado na impressão', { pedidoId: pedido.id, erro: erro.message })
    );
  });
}

function dispararImpressaoFechamento(caixa, resumo) {
  setImmediate(() => {
    const linhas = montarLinhasFechamento(caixa, resumo);
    const tarefa =
      MODO_IMPRESSAO === 'queue'
        ? enfileirar('fechamento', caixa.id, comLogo(linhas))
        : emitir(linhas, `fechamento-caixa-${caixa.id}.txt`, { caixaId: caixa.id });
    tarefa.catch((erro) =>
      logger.erro('erro inesperado no fechamento', { caixaId: caixa.id, erro: erro.message })
    );
  });
}

function dispararImpressaoPreConta(conta) {
  setImmediate(() => {
    const tarefa =
      MODO_IMPRESSAO === 'queue'
        ? enfileirar('pre_conta', conta.mesa?.id ?? null, comLogo(montarLinhasPreConta(conta)))
        : imprimirPreConta(conta);
    tarefa.catch((erro) =>
      logger.erro('erro inesperado na pré-conta', { mesa: conta.mesa?.numero, erro: erro.message })
    );
  });
}

module.exports = {
  dispararImpressao,
  dispararImpressaoPreConta,
  dispararImpressaoFechamento,
  imprimirCupom,
  montarLinhasCupom,
  montarLinhasPreConta,
  montarLinhasFechamento,
  montarLinhasTeste,
  enfileirarTeste,
  LARGURA,
};

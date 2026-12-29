/*
 * Letras e blocos do cupom de 80mm.
 *
 * Os comandos ESC/POS vão DENTRO do texto da linha: o agente do PC do caixa
 * repassa a linha como está, então o visual muda só com a atualização do
 * servidor. Regras para continuar assim:
 *  - a linha inteira, COM os comandos, cabe em 48 caracteres: a biblioteca do
 *    agente conta comando como letra e quebraria a linha no meio;
 *  - nenhum parâmetro pode valer 10 (é a quebra que separa as linhas);
 *  - só bytes até 127 (acima disso o agente converte para a página de código);
 *  - cada linha declara o próprio estilo, sem depender da anterior.
 *
 * Tamanhos no papel (203 dpi): normal 3mm de altura e 48 colunas; ALTA 6mm e
 * 48 colunas; GRANDE 6mm e 24 colunas; ENORME 9mm e 16 colunas.
 */
const LARGURA = 48;

const NORMAL = { l: 1, a: 1 };
const ALTA = { l: 1, a: 2 };
const GRANDE = { l: 2, a: 2 };
const ENORME = { l: 3, a: 3 };

const ESC = '\x1b';
const GS = '\x1d';
const codigo = (n) => String.fromCharCode(n);
// ESC ! (estilo), ESC E (negrito), ESC 3 e ESC 2 (entrelinha), GS B (fundo preto), GS ! (tamanho)
const COMANDOS = /\x1b[!E3][\s\S]|\x1b2|\x1d[B!][\s\S]/g; // eslint-disable-line no-control-regex

const colunas = (tamanho = NORMAL) => LARGURA / tamanho.l;

/** Texto como o olho lê no papel, sem os comandos (arquivo .txt e testes). */
const semComandos = (linha) =>
  linha.replace(COMANDOS, '').replace(/([^\t]*)\t/g, (_, t) => t.padEnd(Math.floor(t.length / 8) * 8 + 8));

/**
 * Texto digitado por gente (nome, endereço, observação do cardápio público)
 * nunca chega cru à impressora: um caractere de controle ali viraria comando,
 * inclusive o que abre a gaveta. Emoji também sai: a impressora não tem.
 */
function limpar(texto) {
  return String(texto ?? '')
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7e\u00a1-\u00ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Comandos que abrem a linha. ESC ! troca tamanho e negrito de uma vez só.
function abertura({ tamanho = NORMAL, negrito = false } = {}) {
  // entrelinha folgada: sem isso as letras altas encostam umas nas outras
  const entrelinha = tamanho.a > 1 ? `${ESC}3${codigo(tamanho.a * 24 + 10)}` : `${ESC}2`;
  const estilo = (negrito ? 8 : 0) + (tamanho.a > 1 ? 16 : 0) + (tamanho.l > 1 ? 32 : 0);
  return `${entrelinha}${ESC}!${codigo(estilo)}`;
}

const linha = (texto, opcoes) => abertura(opcoes) + texto;

// Colunas que sobram para o texto depois dos comandos
const cabe = (opcoes) => Math.min(colunas(opcoes?.tamanho), LARGURA - abertura(opcoes).length);

function quebrar(texto, largura) {
  const linhas = [];
  let atual = '';
  for (let palavra of limpar(texto).split(' ')) {
    while (palavra.length > largura) {
      // palavra maior que o papel (link, texto sem espaço): corta em pedaços
      if (atual) linhas.push(atual);
      atual = '';
      linhas.push(palavra.slice(0, largura));
      palavra = palavra.slice(largura);
    }
    const junto = atual ? `${atual} ${palavra}` : palavra;
    if (junto.length > largura) {
      linhas.push(atual);
      atual = palavra;
    } else {
      atual = junto;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/** Parágrafo com quebra automática. */
function paragrafo(texto, opcoes = {}) {
  const { recuo = 0 } = opcoes;
  return quebrar(texto, cabe(opcoes) - recuo).map((l) => linha(' '.repeat(recuo) + l, opcoes));
}

function centro(texto, opcoes = {}) {
  const largura = colunas(opcoes.tamanho);
  // recuo + texto + comandos também precisam caber na linha
  const maximo = Math.min(largura, 2 * cabe(opcoes) - largura);
  return quebrar(texto, maximo).map((l) =>
    linha(' '.repeat(Math.floor((largura - l.length) / 2)) + l, opcoes)
  );
}

/** Tarja preta de ponta a ponta, letra branca (GRANDE ou ENORME). */
function tarja(texto, { tamanho = ENORME } = {}) {
  const largura = colunas(tamanho);
  const antes =
    `${ESC}3${codigo(tamanho.a * 24)}${GS}!${codigo((tamanho.l - 1) * 16 + tamanho.a - 1)}` +
    `${ESC}E${codigo(1)}${GS}B${codigo(1)}`;
  const depois = `${GS}B${codigo(0)}${ESC}E${codigo(0)}${GS}!${codigo(0)}`;
  return quebrar(texto, largura).map((l) => {
    const recuo = Math.floor((largura - l.length) / 2);
    return antes + ' '.repeat(recuo) + l + ' '.repeat(largura - l.length - recuo) + depois;
  });
}

// Vão entre o texto e o valor. A tabulação (paradas de 8 em 8 colunas, padrão
// ESC/POS) gasta um caractere onde os espaços gastariam até oito.
function vao(de, ate, limite) {
  if (ate - de <= limite) return ' '.repeat(ate - de);
  const parada = Math.floor(ate / 8) * 8;
  return '\t'.repeat(parada / 8 - Math.floor(de / 8)) + ' '.repeat(ate - parada);
}

/** Texto à esquerda e valor à direita; texto comprido continua embaixo. */
function valor(esquerda, direita, opcoes = {}) {
  const largura = colunas(opcoes.tamanho);
  const dir = String(direita);
  const sobra = LARGURA - abertura(opcoes).length - dir.length;
  for (let maximo = largura - dir.length - 1; ; maximo--) {
    const [primeira = '', ...resto] = quebrar(esquerda, maximo);
    const meio = vao(primeira.length, largura - dir.length, sobra - primeira.length);
    if (primeira.length + meio.length <= sobra || maximo <= 8) {
      return [linha(primeira + meio + dir, opcoes), ...resto.map((l) => linha(l, opcoes))];
    }
  }
}

/** Quantidade à esquerda e nome com recuo: "2x Carne". */
function item(quantidade, nome, opcoes = {}) {
  const prefixo = `${quantidade}x `;
  const recuo = ' '.repeat(prefixo.length);
  return quebrar(nome, cabe(opcoes) - prefixo.length).map((l, i) =>
    linha((i ? recuo : prefixo) + l, opcoes)
  );
}

// "_" encosta um no outro e sai como risco contínuo; em largura dupla, metade
// dos caracteres cobre o papel inteiro
const risco = () => `${ESC}2${ESC}!${codigo(32)}${'_'.repeat(LARGURA / 2)}`;
const espaco = () => abertura();

module.exports = {
  LARGURA, NORMAL, ALTA, GRANDE, ENORME,
  semComandos, limpar,
  paragrafo, centro, tarja, valor, item, risco, espaco,
};

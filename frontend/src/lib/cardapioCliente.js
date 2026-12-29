// Organização do cardápio do CLIENTE (/cardapio). Só apresentação: agrupa o
// que a API manda, sem mudar produto, nome gravado nem preço.

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const combina = (nome, termo) => semAcento(nome).includes(semAcento(termo).trim());

// A API manda as categorias em ordem alfabética (Bebidas primeiro). Na loja o
// carro-chefe é o espetinho: ele abre a página e a bebida fecha.
const ORDEM = ['espetinho', 'guarnic'];
const peso = (nome) => {
  const n = semAcento(nome);
  if (ehBebida(nome)) return ORDEM.length + 1;
  const i = ORDEM.findIndex((p) => n.startsWith(p));
  return i < 0 ? ORDEM.length : i;
};
export const ehBebida = (nome) => semAcento(nome).startsWith('bebida');
export const ordenarCategorias = (categorias) => [...categorias].sort((a, b) => peso(a.nome) - peso(b.nome));

// Do maior preço para o menor; dentro do preço, a ordem da API.
export function agruparPorPreco(itens) {
  const grupos = new Map();
  for (const p of itens) grupos.set(p.preco, [...(grupos.get(p.preco) ?? []), p]);
  return [...grupos].sort((a, b) => b[0] - a[0]).map(([preco, lista]) => ({ preco, itens: lista }));
}

// "Meio Baião P" + "Baião G" -> Baião [P, G]
const TAMANHO = /^(.*\S)\s+(P|M|G|Porção)$/;
const ORDEM_TAMANHO = ['P', 'M', 'G', 'Porção'];
export function lerTamanho(nome) {
  const m = TAMANHO.exec(nome.trim());
  if (!m) return { base: nome.trim(), tamanho: null };
  return { base: m[1].replace(/^Meio\s+/i, '').replace(/\s+-\s+/, ' '), tamanho: m[2] };
}
export function agruparTamanhos(itens) {
  const grupos = new Map();
  for (const p of itens) {
    const { base, tamanho } = lerTamanho(p.nome);
    const chave = semAcento(base);
    if (!grupos.has(chave)) grupos.set(chave, { nome: base, opcoes: [] });
    grupos.get(chave).opcoes.push({ tamanho, produto: p });
  }
  for (const g of grupos.values()) {
    g.opcoes.sort((a, b) => ORDEM_TAMANHO.indexOf(a.tamanho) - ORDEM_TAMANHO.indexOf(b.tamanho));
  }
  return [...grupos.values()];
}
export const temTamanhos = (itens) => itens.filter((p) => lerTamanho(p.nome).tamanho).length * 2 >= itens.length;

// Bebida sem tipo reconhecido vai para "Outras bebidas": nunca chamar de
// "Sem álcool" algo que a gente não sabe o que é.
const TIPOS_BEBIDA = [
  ['Sem álcool', /sem alcool|zero alcool|cajuina|refri|coca|guarana|fanta|sprite|suco|agua|h2oh/],
  ['Cervejas', /cerveja|heineken|stella|spaten|brahma|skol|bohemia|budweiser|itaipava|antarctica|corona|original|amstel/],
  ['Cachaças', /cachaca/],
];
export function agruparBebidas(itens) {
  const nomes = ['Cervejas', 'Sem álcool', 'Cachaças', 'Outras bebidas'];
  const grupos = Object.fromEntries(nomes.map((n) => [n, []]));
  for (const p of itens) {
    const tipo = TIPOS_BEBIDA.find(([, re]) => re.test(semAcento(p.nome)))?.[0] ?? 'Outras bebidas';
    grupos[tipo].push(p);
  }
  return nomes.filter((n) => grupos[n].length).map((n) => ({ nome: n, itens: grupos[n] }));
}

// Saudação pela hora da LOJA (Fortaleza), não a do aparelho.
export function saudacao(agora = new Date()) {
  const h = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Fortaleza', hour: '2-digit', hourCycle: 'h23' }).format(agora)
  );
  if (h >= 5 && h < 12) return 'Bom dia';
  return h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
}
export function primeiroNome(nome) {
  const n = String(nome ?? '').trim().split(/\s+/)[0];
  return n.length >= 2 && n.length <= 10 ? n : '';
}

// Pedir de novo: remonta a sacola com o cardápio de AGORA (preço atual). Item
// que saiu do cardápio não entra, e o nome dele volta para avisar o cliente.
export function refazerSacola(itens, categorias) {
  const atuais = new Map(categorias.flatMap((c) => c.itens).map((p) => [p.id, p]));
  const linhas = [];
  const faltando = [];
  for (const i of itens ?? []) {
    const produto = atuais.get(i.produtoId);
    if (produto) linhas.push({ produto, quantidade: i.quantidade, observacao: i.observacao ?? '' });
    else faltando.push(i.nome);
  }
  return { linhas, faltando };
}

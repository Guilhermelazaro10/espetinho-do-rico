import { describe, it, expect } from 'vitest';
import {
  ordenarCategorias, agruparPorPreco, agruparTamanhos, temTamanhos, agruparBebidas, saudacao,
  primeiroNome, refazerSacola, combina,
} from './cardapioCliente';

const p = (id, nome, preco) => ({ id, nome, preco });

describe('cardápio do cliente', () => {
  it('abre em espetinho e fecha em bebida; categoria nova fica no meio', () => {
    const r = ordenarCategorias(['Bebidas', 'Doces', 'Espetinhos', 'Guarnições'].map((nome) => ({ nome })));
    expect(r.map((c) => c.nome)).toEqual(['Espetinhos', 'Guarnições', 'Doces', 'Bebidas']);
  });
  it('agrupa por preço, do maior para o menor, sem perder item', () => {
    const g = agruparPorPreco([p(1, 'Carne', 700), p(2, 'Maminha', 1200), p(3, 'Frango', 700)]);
    expect(g.map((x) => [x.preco, x.itens.length])).toEqual([[1200, 1], [700, 2]]);
  });
  it('junta P e G do mesmo prato e mantém o produto original', () => {
    const itens = [p(1, 'Baião G', 1000), p(2, 'Meio Baião P', 600), p(3, 'Misto - Baião/Cuscuz P', 700), p(4, 'Farofa', 300)];
    const g = agruparTamanhos(itens);
    expect(g[0].nome).toBe('Baião');
    expect(g[0].opcoes.map((o) => [o.tamanho, o.produto.id])).toEqual([['P', 2], ['G', 1]]);
    expect(g[1].nome).toBe('Misto Baião/Cuscuz');
    expect(g[2].opcoes[0].tamanho).toBeNull();
    expect(temTamanhos(itens)).toBe(true);
    expect(temTamanhos([p(1, 'Carne', 700)])).toBe(false);
  });
  it('bebida desconhecida nunca é anunciada como sem álcool', () => {
    const g = agruparBebidas([p(1, 'Caipirinha', 900), p(2, 'Água', 250), p(3, 'Brahma 600ml', 1000), p(4, 'Heineken Zero Álcool', 900)]);
    expect(Object.fromEntries(g.map((x) => [x.nome, x.itens.map((i) => i.id)]))).toEqual({
      Cervejas: [3], 'Sem álcool': [2, 4], 'Outras bebidas': [1],
    });
  });
  it('saudação usa a hora de Fortaleza', () => {
    expect(saudacao(new Date('2026-01-10T12:00:00Z'))).toBe('Bom dia'); // 09h
    expect(saudacao(new Date('2026-01-10T18:00:00Z'))).toBe('Boa tarde'); // 15h
    expect(saudacao(new Date('2026-01-11T02:00:00Z'))).toBe('Boa noite'); // 23h
    expect(primeiroNome(' Maria Silva ')).toBe('Maria');
    expect(primeiroNome('Wellingtonnnnnn')).toBe('');
  });
  it('pedir de novo usa o preço de hoje e avisa o que saiu', () => {
    const cat = [{ nome: 'Espetinhos', itens: [p(1, 'Carne', 800)] }];
    const r = refazerSacola(
      [{ produtoId: 1, nome: 'Carne', quantidade: 2, observacao: 'bem passado' }, { produtoId: 9, nome: 'Picanha', quantidade: 1 }],
      cat
    );
    expect(r.linhas).toEqual([{ produto: cat[0].itens[0], quantidade: 2, observacao: 'bem passado' }]);
    expect(r.faltando).toEqual(['Picanha']);
  });
  it('busca ignora acento', () => expect(combina('Guaraná', 'guarana ')).toBe(true));
});

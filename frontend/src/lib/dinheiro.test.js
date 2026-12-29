import { describe, it, expect } from 'vitest';
import { lerCentavos, moeda, paraCentavos } from './api';
import { desdeMin, minutosDesde } from './datas';

// Dinheiro é digitado como texto ("12,50") e vira CENTAVOS inteiros.
// Esses testes travam os casos que já quebraram PDV por aí: milhar com
// ponto, entrada inválida, negativo e arredondamento.
describe('paraCentavos — entrada de dinheiro digitada', () => {
  it('converte reais com vírgula', () => {
    expect(paraCentavos('12,50')).toBe(1250);
    expect(paraCentavos('0,05')).toBe(5);
  });

  it('aceita milhar com ponto (1.234,56)', () => {
    expect(paraCentavos('1.234,56')).toBe(123456);
  });

  it('inteiro sem centavos vale x100', () => {
    expect(paraCentavos('7')).toBe(700);
  });

  it('entrada inválida vira zero (nunca NaN)', () => {
    expect(paraCentavos('abc')).toBe(0);
    expect(paraCentavos('')).toBe(0);
  });

  it('negativo vira zero (não existe pagamento negativo)', () => {
    expect(paraCentavos('-10,00')).toBe(0);
  });

  it('arredonda meio centavo sem perder precisão binária', () => {
    expect(paraCentavos('0,1') + paraCentavos('0,2')).toBe(30); // 0.1+0.2 já era…
  });
});

describe('ponto digitado no lugar da vírgula', () => {
  it.each([
    ['12.50', 1250],
    ['12.5', 1250],
    ['50.00', 5000],
    ['0.50', 50],
    ['1.250', 125000], // três dígitos: é milhar
    ['1.250,5', 125050],
    ['12.345.678,90', 1234567890],
    ['R$ 12,50', 1250],
    ['12,', 1200],
    [',50', 50],
  ])('%s', (texto, centavos) => {
    expect(paraCentavos(texto)).toBe(centavos);
    expect(lerCentavos(texto)).toBe(centavos);
  });

  it.each(['', ' ', 'abc', '-10', '1.2.3', '12,505', '1,234.56', '12,5,0', ',', '.', null, undefined])(
    '%s não é valor: null, para a tela avisar',
    (texto) => expect(lerCentavos(texto)).toBeNull()
  );
});

describe('moeda — exibição em reais', () => {
  it('formata centavos como BRL', () => {
    expect(moeda(1250)).toMatch(/R\$\s?12,50/);
  });

  it('nulo/indefinido mostra zero em vez de quebrar', () => {
    expect(moeda(null)).toMatch(/R\$\s?0,00/);
    expect(moeda(undefined)).toMatch(/R\$\s?0,00/);
  });
});

describe('tempo decorrido (cards do delivery/cozinha)', () => {
  const base = new Date('2026-07-05T20:00:00.000Z').getTime();

  it('menos de 1 minuto é "agora"', () => {
    expect(desdeMin(new Date(base - 20_000).toISOString(), base)).toBe('agora');
  });

  it('minutos exibem "há X min"', () => {
    expect(desdeMin(new Date(base - 12 * 60_000).toISOString(), base)).toBe('há 12 min');
  });

  it('acima de 1h vira "há 1h05"', () => {
    expect(desdeMin(new Date(base - 65 * 60_000).toISOString(), base)).toBe('há 1h05');
  });

  it('relógio adiantado no cliente não gera minutos negativos', () => {
    expect(minutosDesde(new Date(base + 60_000).toISOString(), base)).toBe(0);
  });
});

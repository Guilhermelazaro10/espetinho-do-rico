const { ThermalPrinter, PrinterTypes, CharacterSet } = require('node-thermal-printer');
const servico = require('../src/services/printerService');
const { semComandos, valor, ALTA, GRANDE, LARGURA } = require('../src/services/cupomLayout');

/*
 * O agente do PC do caixa repassa cada linha para a biblioteca da impressora,
 * que quebra linhas com mais de 48 caracteres contando os comandos. Aqui a
 * linha passa pela MESMA biblioteca, para o erro aparecer no teste e não no papel.
 */
const NOMES = ['Carne', 'Misto - Baião/Cuscuz G', 'Misto Cuscuz/Arroz de Leite', 'Stella Pure gold long neck', 'X'.repeat(60)];
const itens = NOMES.map((nome, i) => ({
  quantidade: [1, 12, 100][i % 3],
  precoUnitario: [500, 2200, 123456][i % 3],
  observacao: i % 2 ? `sem coentro, bem passada ${'a'.repeat(70)}` : null,
  produto: { nome },
}));
const base = { id: 123456, criadoEm: '2026-12-29T22:14:00Z', total: 12345678, itens, criadoPor: 'Nome de garçom bem comprido mesmo para testar a quebra' };
const cliente = { clienteNome: 'Maria Aparecida do Nascimento Albuquerque', clienteTelefone: '(88) 90000-0000', clienteEndereco: 'Rua do Exemplo Muito Comprido, 1000, Centro, ao lado da praça da matriz' };
const conta = { mesa: { numero: 7 }, comandas: [{ itens }], subtotal: 12345678, taxa: 1234567, totalDevido: 13580245, pago: 100000, saldoDevedor: 13480245 };
const caixa = { id: 41, abertoPor: base.criadoPor, abertoEm: base.criadoEm, fechadoPor: base.criadoPor, fechadoEm: base.criadoEm, fundoAbertura: 15000, observacao: 'faltou troco '.repeat(12) };
const resumo = { porForma: { dinheiro: { lancamentos: 12, valor: 48000 }, cartao: { lancamentos: 210, valor: 13205000 } }, recebidoTotal: 13253000, recebidoDinheiro: 48000, suprimentos: 1000, sangrias: 20000, esperadoDinheiro: 44000, valorContado: 42800, diferenca: -1200 };

const CUPONS = {
  mesa: servico.montarLinhasCupom({ ...base, tipo: 'MESA', mesa: { numero: 7 } }),
  entrega: servico.montarLinhasCupom({ ...base, ...cliente, tipo: 'DELIVERY', origem: 'online', taxaEntrega: 300, pagamentoPretendido: 'dinheiro', trocoPara: 20000000 }),
  retirada: servico.montarLinhasCupom({ ...base, ...cliente, tipo: 'BALCAO', origem: 'online', agendadoPara: 'amanhã às 17:00 (quarta)' }),
  'venda rápida': servico.montarLinhasCupom({ ...base, tipo: 'BALCAO', pagoAntecipado: true }),
  conta: servico.montarLinhasPreConta(conta),
  fechamento: servico.montarLinhasFechamento(caixa, resumo),
  teste: servico.montarLinhasTeste(),
};

describe.each(Object.entries(CUPONS))('cupom de %s no papel', (_nome, linhas) => {
  it('a biblioteca do agente não quebra nenhuma linha', () => {
    for (const linha of linhas) {
      const impressora = new ThermalPrinter({ type: PrinterTypes.EPSON, interface: 'tcp://127.0.0.1:9', characterSet: CharacterSet.WPC1252 });
      impressora.clear();
      impressora.println(linha);
      const quebras = [...impressora.getBuffer()].filter((b) => b === 10).length;
      expect([semComandos(linha), quebras]).toEqual([semComandos(linha), 1]);
    }
  });

  it('nada passa da largura da bobina, contando a letra larga', () => {
    for (const linha of linhas) {
      const larga = /\x1b!([\s\S])/.exec(linha)?.[1].charCodeAt(0) & 32 ? 2 : 1; // eslint-disable-line no-control-regex
      const gs = /\x1d!([\s\S])/.exec(linha); // eslint-disable-line no-control-regex
      const colunas = semComandos(linha).length * (gs ? (gs[1].charCodeAt(0) >> 4) + 1 : larga);
      expect(colunas).toBeLessThanOrEqual(LARGURA);
    }
  });
});

describe('layout do cupom', () => {
  it('valor encosta na margem direita, com ou sem tabulação', () => {
    for (const nome of ['1x Carne', '12x Misto - Baião/Cuscuz G', '5x Misto Cuscuz/Arroz de Leite']) {
      expect(semComandos(valor(nome, 'R$ 35,00', { tamanho: ALTA })[0])).toHaveLength(48);
    }
    expect(semComandos(valor('TOTAL', 'R$ 35,00', { tamanho: GRANDE })[0])).toHaveLength(24);
  });

  it('texto do cardápio público não vira comando da impressora', () => {
    // ESC p abre a gaveta; [[LOGO]] em linha própria seria trocado pelo agente
    const veneno = 'oi\x1bp\x00\x19\x19\x1dV\x00\n[[LOGO]]\ntchau 🔥';
    const linhas = servico.montarLinhasCupom({
      ...base, tipo: 'DELIVERY', origem: 'online', clienteNome: veneno, clienteTelefone: veneno, clienteEndereco: veneno,
      itens: [{ quantidade: 1, produto: { nome: 'Carne' }, observacao: veneno }],
    });
    const tudo = linhas.join('\n');
    expect(tudo).not.toMatch(/\x1b[pP]|\x1d[vV]/); // eslint-disable-line no-control-regex
    expect(linhas).not.toContain('[[LOGO]]');
    expect(linhas.every((l) => !l.includes('\n'))).toBe(true);
    expect(semComandos(tudo)).toMatch(/tchau/);
  });
});

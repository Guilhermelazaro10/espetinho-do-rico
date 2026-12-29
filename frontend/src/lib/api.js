import { obterSessao, limparSessao } from './sessao';
import { baseUrl } from './servidor';

/*
 * Cliente HTTP da API do PDV.
 * - Convenção monetária: a API fala em CENTAVOS (inteiros); `moeda()` formata.
 * - Token JWT vai em todas as chamadas; 401 derruba a sessão local.
 * - Falha de rede marca err.offline para a fila offline do garçom decidir.
 */
async function requisitar(rota, opcoes = {}) {
  const sessao = obterSessao();
  let res;
  try {
    res = await fetch(`${baseUrl()}/api${rota}`, {
      ...opcoes,
      headers: {
        'Content-Type': 'application/json',
        ...(sessao?.token ? { Authorization: `Bearer ${sessao.token}` } : {}),
        ...opcoes.headers,
      },
      body: opcoes.body != null ? JSON.stringify(opcoes.body) : undefined,
    });
  } catch {
    const erro = new Error('Servidor indisponível. Verifique a conexão.');
    erro.offline = true;
    throw erro;
  }

  if (res.status === 401 && !rota.startsWith('/auth')) {
    limparSessao();
    window.dispatchEvent(new Event('pdv:sessao-expirada'));
    const erro = new Error('Sessão expirada — entre novamente');
    erro.status = 401;
    throw erro;
  }
  if (res.status === 204) return null;

  const dados = await res.json().catch(() => null);
  if (!res.ok) {
    const erro = new Error(dados?.erro || `Erro ${res.status} no servidor`);
    erro.status = res.status;
    if (res.status === 503) erro.offline = true; // service worker sem rede
    throw erro;
  }
  return dados;
}

export const api = {
  auth: {
    login: (pin) => requisitar('/auth/login', { method: 'POST', body: { pin } }),
  },
  mesas: {
    listar: () => requisitar('/mesas'),
    criar: (numero) => requisitar('/mesas', { method: 'POST', body: numero ? { numero } : {} }),
    remover: (id) => requisitar(`/mesas/${id}`, { method: 'DELETE' }),
    conta: (id) => requisitar(`/mesas/${id}/conta`),
    preConta: (id) => requisitar(`/mesas/${id}/pre-conta`, { method: 'POST' }),
    pagar: (id, pagamento) =>
      requisitar(`/mesas/${id}/pagamentos`, { method: 'POST', body: pagamento }),
    definirTaxa: (id, ativa) =>
      requisitar(`/mesas/${id}/taxa`, { method: 'PATCH', body: { ativa } }),
    atualizarStatus: (id, status) =>
      requisitar(`/mesas/${id}/status`, { method: 'PATCH', body: { status } }),
    transferir: (id, destinoId) =>
      requisitar(`/mesas/${id}/transferir`, { method: 'POST', body: { destinoId } }),
    transferirItem: (itemId, destinoId) =>
      requisitar(`/mesas/itens/${itemId}/transferir`, { method: 'POST', body: { destinoId } }),
  },
  pedidos: {
    listarAbertos: (tipo) =>
      requisitar(`/pedidos?abertos=true${tipo ? `&tipo=${tipo}` : ''}`),
    listarPendentes: () => requisitar('/pedidos?status=pendente'),
    buscarCliente: (telefone) => requisitar(`/pedidos/cliente?telefone=${encodeURIComponent(telefone)}`),
    criar: (corpo) => requisitar('/pedidos', { method: 'POST', body: corpo }),
    vendaRapida: (corpo) => requisitar('/pedidos/venda-rapida', { method: 'POST', body: corpo }),
    atualizarStatus: (id, status) =>
      requisitar(`/pedidos/${id}/status`, { method: 'PATCH', body: { status } }),
    pagar: (id, formaPagamento) =>
      requisitar(`/pedidos/${id}/pagamento`, { method: 'PATCH', body: { formaPagamento } }),
    cancelar: (id, motivo) =>
      requisitar(`/pedidos/${id}/cancelar`, { method: 'POST', body: { motivo } }),
    aceitar: (id) => requisitar(`/pedidos/${id}/aceitar`, { method: 'POST' }),
    recusar: (id, motivo) =>
      requisitar(`/pedidos/${id}/recusar`, { method: 'POST', body: { motivo } }),
    removerItem: (pedidoId, itemId, quantidade) =>
      requisitar(
        `/pedidos/${pedidoId}/itens/${itemId}${quantidade ? `?quantidade=${quantidade}` : ''}`,
        { method: 'DELETE' }
      ),
    imprimir: (id) => requisitar(`/pedidos/${id}/imprimir`, { method: 'POST' }),
  },
  produtos: {
    listar: (incluirInativos = false) =>
      requisitar(`/produtos${incluirInativos ? '?incluirInativos=true' : ''}`),
    criar: (corpo) => requisitar('/produtos', { method: 'POST', body: corpo }),
    atualizar: (id, corpo) => requisitar(`/produtos/${id}`, { method: 'PUT', body: corpo }),
    desativar: (id) => requisitar(`/produtos/${id}`, { method: 'DELETE' }),
    reativar: (id) => requisitar(`/produtos/${id}/reativar`, { method: 'POST' }),
  },
  usuarios: {
    listar: () => requisitar('/usuarios'),
    criar: (corpo) => requisitar('/usuarios', { method: 'POST', body: corpo }),
    novoPin: (id) => requisitar(`/usuarios/${id}/novo-pin`, { method: 'POST' }),
    desligar: (id) => requisitar(`/usuarios/${id}`, { method: 'DELETE' }),
  },
  relatorios: {
    faturamento: (periodo = 'dia') => requisitar(`/relatorios/faturamento?periodo=${periodo}`),
    auditoria: (limite = 50) => requisitar(`/relatorios/auditoria?limite=${limite}`),
  },
  rede: {
    info: () => requisitar('/rede'),
  },
  loja: {
    estado: () => requisitar('/loja'),
    definirDelivery: (ativo) => requisitar('/loja/delivery', { method: 'PATCH', body: { ativo } }),
  },
  avisos: {
    situacao: () => requisitar('/avisos'),
    ligar: (inscricao) => requisitar('/avisos', { method: 'POST', body: inscricao }),
    testar: (id) => requisitar(`/avisos/${id}/teste`, { method: 'POST' }),
    desligar: (id) => requisitar(`/avisos/${id}`, { method: 'DELETE' }),
  },
  caixa: {
    atual: () => requisitar('/caixa/atual'),
    abrir: (fundoAbertura) => requisitar('/caixa/abrir', { method: 'POST', body: { fundoAbertura } }),
    movimento: (corpo) => requisitar('/caixa/movimento', { method: 'POST', body: corpo }),
    fechar: (corpo) => requisitar('/caixa/fechar', { method: 'POST', body: corpo }),
  },
  perfil: {
    trocarPin: (corpo) => requisitar('/perfil/trocar-pin', { method: 'POST', body: corpo }),
  },
  impressora: {
    resumo: () => requisitar('/impressora'),
    teste: () => requisitar('/impressora/teste', { method: 'POST' }),
    reimprimir: (id) => requisitar(`/impressora/${id}/reimprimir`, { method: 'POST' }),
  },
  publico: {
    cardapio: () => requisitar('/publico/cardapio'),
    pedir: (corpo) => requisitar('/publico/pedidos', { method: 'POST', body: corpo }),
    acompanhar: (codigo) => requisitar(`/publico/pedidos/acompanhar/${encodeURIComponent(codigo)}`),
  },
};

// Formata CENTAVOS como moeda brasileira
export function moeda(centavos) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    (centavos ?? 0) / 100
  );
}

// Formato curto para rótulo de gráfico: "R$ 850", "R$ 1,2 mil", "R$ 15 mil".
// Só exibição (arredonda); conta de dinheiro continua em centavos inteiros.
export function moedaCurta(centavos) {
  const reais = (centavos ?? 0) / 100;
  if (Math.abs(reais) < 1000) return `R$ ${Math.round(reais)}`;
  const mil = reais / 1000;
  const casas = Math.abs(mil) < 10 ? 1 : 0;
  return `R$ ${mil.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })} mil`;
}

/*
 * Lê um valor em reais digitado e devolve CENTAVOS inteiros, ou null se não
 * dá para ter certeza do que a pessoa quis dizer. Quem grava dinheiro usa esta
 * e avisa no null: transformar erro de digitação em R$ 0,00 fecha caixa errado.
 *
 * O ponto é milhar só quando separa grupos de três ("1.250" = mil duzentos e
 * cinquenta); com um ou dois dígitos depois, é decimal ("12.50" = doze e
 * cinquenta — é o que o teclado de muito celular oferece).
 */
export function lerCentavos(texto) {
  const limpo = String(texto ?? '').replace(/^\s*R\$/i, '').replace(/\s/g, '');
  const partes =
    /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{0,2}))?$/.exec(limpo) ?? /^(\d*)(?:[.,](\d{0,2}))?$/.exec(limpo);
  if (!partes || !/\d/.test(limpo)) return null;
  const reais = Number((partes[1] || '0').replace(/\./g, ''));
  const centavos = Number((partes[2] ?? '').padEnd(2, '0'));
  const total = reais * 100 + centavos;
  return Number.isSafeInteger(total) ? total : null;
}

// Versão para prévia na tela enquanto digita (inválido aparece como zero)
export function paraCentavos(texto) {
  return lerCentavos(texto) ?? 0;
}

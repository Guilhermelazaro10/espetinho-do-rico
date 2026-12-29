const webpush = require('web-push');
const prisma = require('../lib/prisma');
const AppError = require('../errors/AppError');
const logger = require('../lib/logger');
const auditoriaService = require('./auditoriaService');
const { exigirTextoAte } = require('../utils/limiteTexto');
const { PAPEIS, TIPOS_PEDIDO } = require('../constantes');

/*
 * Aviso no celular do GERENTE quando entra pedido online, mesmo com o sistema
 * fechado (Web Push). Só recebe o aparelho em que ele tocou em "Ligar avisos".
 */

const CHAVE_CONFIG = 'avisos_vapid';
const CONTATO = 'https://espetinhodorico.com'; // exigido pelo protocolo (VAPID)

// O endereço vem do navegador e o servidor faz um POST nele: sem esta lista,
// daria para apontar o servidor para a rede interna (SSRF).
const SERVICOS_DE_AVISO = [
  /^fcm\.googleapis\.com$/, // Chrome e Edge no Android
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // iPhone e Safari
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge no Windows
];

let chaves = null;

// O par de chaves nasce no primeiro uso e fica no banco: trocar a chave
// desligaria os avisos de todos os aparelhos.
async function obterChaves() {
  if (chaves) return chaves;
  const buscar = () => prisma.configuracao.findUnique({ where: { chave: CHAVE_CONFIG } });
  let linha = await buscar();
  if (!linha) {
    try {
      linha = await prisma.configuracao.create({
        data: { chave: CHAVE_CONFIG, valor: JSON.stringify(webpush.generateVAPIDKeys()) },
      });
    } catch (erro) {
      if (erro.code !== 'P2002') throw erro; // outro pedido criou no mesmo instante
      linha = await buscar();
    }
  }
  chaves = JSON.parse(linha.valor);
  return chaves;
}

function lerInscricao(dados) {
  const { endpoint, keys } = dados ?? {};
  const invalida = () => new AppError('Inscrição de aviso inválida');
  if (typeof endpoint !== 'string' || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
    throw invalida();
  }
  exigirTextoAte(endpoint, 1000, 'Endereço do aviso');
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw invalida();
  }
  if (url.protocol !== 'https:' || url.port || !SERVICOS_DE_AVISO.some((s) => s.test(url.hostname))) throw invalida();
  // Tamanhos fixos do protocolo: ponto P-256 (65 bytes) e segredo (16 bytes)
  if (Buffer.from(keys.p256dh, 'base64url').length !== 65 || Buffer.from(keys.auth, 'base64url').length !== 16) {
    throw invalida();
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

async function situacao() {
  const [{ publicKey }, aparelhos] = await Promise.all([
    obterChaves(),
    prisma.inscricaoAviso.findMany({
      where: { usuario: { ativo: true, papel: PAPEIS.GERENTE } },
      orderBy: { criadoEm: 'asc' },
      select: { id: true, criadoEm: true, usuario: { select: { nome: true } } },
    }),
  ]);
  return {
    chavePublica: publicKey,
    aparelhos: aparelhos.map((a) => ({ id: a.id, nome: a.usuario.nome, desde: a.criadoEm })),
  };
}

// O mesmo aparelho reenviando a inscrição não duplica: atualiza a que existe
async function inscrever(dados, usuario) {
  const inscricao = lerInscricao(dados);
  const antes = await prisma.inscricaoAviso.findUnique({ where: { endpoint: inscricao.endpoint } });
  const { id } = await prisma.inscricaoAviso.upsert({
    where: { endpoint: inscricao.endpoint },
    create: { ...inscricao, usuarioId: usuario.id },
    update: { ...inscricao, usuarioId: usuario.id },
  });
  if (antes?.usuarioId !== usuario.id) {
    auditoriaService.registrar(usuario, 'aviso_celular_ligado', `Avisos de pedido online ligados no aparelho #${id}`);
  }
  return { id };
}

async function remover(id, usuario) {
  const { count } = await prisma.inscricaoAviso.deleteMany({ where: { id } });
  if (count > 0) {
    auditoriaService.registrar(usuario, 'aviso_celular_desligado', `Avisos de pedido online desligados no aparelho #${id}`);
  }
  return { ok: true };
}

// Devolve true se o serviço de avisos (Google, Apple...) aceitou a mensagem
async function enviarPara(inscricao, mensagem) {
  const { publicKey, privateKey } = await obterChaves();
  try {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      JSON.stringify(mensagem),
      {
        vapidDetails: { subject: CONTATO, publicKey, privateKey },
        TTL: 30 * 60, // celular sem sinal: depois de meia hora o aviso só confunde
        urgency: 'high',
        timeout: 10000,
      }
    );
    return true;
  } catch (erro) {
    if (erro.statusCode === 404 || erro.statusCode === 410) {
      // O aparelho desligou os avisos ou apagou o ícone: não existe mais
      await prisma.inscricaoAviso.deleteMany({ where: { id: inscricao.id } });
    } else {
      logger.erro('aviso no celular não enviado', { inscricao: inscricao.id, status: erro.statusCode, erro: erro.message });
    }
    return false;
  }
}

function mensagemDoPedido(pedido) {
  const reais = (pedido.total / 100).toFixed(2).replace('.', ',');
  const itens = (pedido.itens ?? []).map((i) => `${i.quantidade}x ${i.produto?.nome ?? 'item'}`).join(', ');
  const partes = [pedido.tipo === TIPOS_PEDIDO.DELIVERY ? 'Entrega' : 'Retirada', `R$ ${reais}`, itens];
  if (pedido.agendadoPara) partes.unshift(`Agendado: ${pedido.agendadoPara}`);
  const texto = partes.filter(Boolean).join(' · ');
  // Sem nome, telefone ou endereço: aparece na tela bloqueada
  return {
    titulo: `Pedido online #${pedido.id}`,
    texto: texto.length > 160 ? `${texto.slice(0, 159)}…` : texto,
    marca: `pedido-${pedido.id}`,
    url: '/#/delivery',
  };
}

// Dispara e esquece: aviso com problema nunca derruba nem atrasa o pedido
async function avisarPedidoOnline(pedido) {
  try {
    const inscricoes = await prisma.inscricaoAviso.findMany({
      where: { usuario: { ativo: true, papel: PAPEIS.GERENTE } },
    });
    if (!inscricoes.length) return;
    const mensagem = mensagemDoPedido(pedido);
    await Promise.all(inscricoes.map((i) => enviarPara(i, mensagem)));
  } catch (erro) {
    logger.erro('falha ao avisar o gerente', { pedidoId: pedido?.id, erro: erro.message });
  }
}

async function testar(id) {
  const inscricao = await prisma.inscricaoAviso.findUnique({ where: { id } });
  const enviado =
    inscricao &&
    (await enviarPara(inscricao, {
      titulo: 'Aviso de teste',
      texto: 'Está funcionando. Os pedidos online vão chegar assim.',
      marca: 'teste',
      url: '/#/avisos',
    }));
  if (!enviado) throw new AppError('O aviso não saiu. Desligue e ligue os avisos neste aparelho.', 502);
  return { ok: true };
}

// Para os testes não vazarem estado entre suítes
function _limparCache() {
  chaves = null;
}

module.exports = { situacao, inscrever, remover, testar, avisarPedidoOnline, mensagemDoPedido, _limparCache };

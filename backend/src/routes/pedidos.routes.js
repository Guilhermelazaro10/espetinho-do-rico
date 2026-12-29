const { Router } = require('express');
const pedidosService = require('../services/pedidosService');
const { somenteGerente } = require('../middlewares/auth');
const parseId = require('../utils/parseId');

const router = Router();

// Leitura, lançamento e fluxo de produção: qualquer usuário autenticado
router.get('/', async (req, res) => {
  const { status, abertos, tipo, limite, pagina } = req.query;
  res.json(
    await pedidosService.listar({ status, abertos: abertos === 'true', tipo, limite, pagina })
  );
});

// Autopreenchimento no balcão pelo telefone (antes de /:id pra não conflitar)
router.get('/cliente', async (req, res) => {
  res.json(await pedidosService.clientePorTelefone(req.query.telefone));
});

router.get('/:id', async (req, res) => {
  res.json(await pedidosService.buscarPorId(parseId(req.params.id)));
});

router.post('/', async (req, res) => {
  const {
    tipo, mesaId, itens,
    clienteNome, clienteTelefone, clienteEndereco, taxaEntrega,
    telefone, endereco, taxa, chaveEnvio,
  } = req.body ?? {};
  res.status(201).json(
    await pedidosService.criar({
      tipo, mesaId, itens,
      clienteNome, clienteTelefone, clienteEndereco, taxaEntrega,
      telefone, endereco, taxa, chaveEnvio,
    }, req.usuario)
  );
});

router.patch('/:id/status', async (req, res) => {
  res.json(await pedidosService.atualizarStatus(parseId(req.params.id), req.body?.status));
});

router.post('/:id/imprimir', async (req, res) => {
  res.json(await pedidosService.reimprimir(parseId(req.params.id))); // comanda de entrega/retirada
});

// Pedidos online: aceitar (vai pra cozinha + imprime) ou recusar
router.post('/:id/aceitar', async (req, res) => {
  res.json(await pedidosService.aceitar(parseId(req.params.id), req.usuario));
});

router.post('/:id/recusar', async (req, res) => {
  res.json(await pedidosService.recusar(parseId(req.params.id), req.body?.motivo, req.usuario));
});

// Dinheiro e correções: EXCLUSIVO do gerente

// Venda rápida no balcão: itens + forma de pagamento, sem cadastro de cliente
router.post('/venda-rapida', somenteGerente, async (req, res) => {
  const { itens, formaPagamento, valorRecebido, entregueNaHora, chaveEnvio } = req.body ?? {};
  res
    .status(201)
    .json(await pedidosService.vendaRapida(
      { itens, formaPagamento, valorRecebido, entregueNaHora, chaveEnvio },
      req.usuario
    ));
});

router.patch('/:id/pagamento', somenteGerente, async (req, res) => {
  res.json(
    await pedidosService.pagarPedido(parseId(req.params.id), req.body?.formaPagamento, req.usuario)
  );
});

router.post('/:id/cancelar', somenteGerente, async (req, res) => {
  res.json(await pedidosService.cancelar(parseId(req.params.id), req.body?.motivo, req.usuario));
});

// ?quantidade=N remove só uma parte (ex.: 1 de "3x carne"); sem ela, o item todo
router.delete('/:id/itens/:itemId', somenteGerente, async (req, res) => {
  res.json(
    await pedidosService.removerItem(
      parseId(req.params.id),
      parseId(req.params.itemId, 'ID do item'),
      req.usuario,
      req.query.quantidade
    )
  );
});

module.exports = router;

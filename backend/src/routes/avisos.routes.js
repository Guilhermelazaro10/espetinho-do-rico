const { Router } = require('express');
const avisosService = require('../services/avisosService');
const { somenteGerente } = require('../middlewares/auth');
const parseId = require('../utils/parseId');

const router = Router();

// Aviso de pedido online no celular: só o gerente liga e só ele recebe
router.use(somenteGerente);

router.get('/', async (req, res) => {
  res.json(await avisosService.situacao());
});

router.post('/', async (req, res) => {
  res.status(201).json(await avisosService.inscrever(req.body, req.usuario));
});

router.post('/:id/teste', async (req, res) => {
  res.json(await avisosService.testar(parseId(req.params.id)));
});

router.delete('/:id', async (req, res) => {
  res.json(await avisosService.remover(parseId(req.params.id), req.usuario));
});

module.exports = router;

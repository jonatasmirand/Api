const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const openFinanceController = require('../controllers/openFinanceController');
const {
  createConnectTokenValidator,
  listConnectionsValidator,
  registerConnectionValidator,
  connectionIdValidator,
  syncLogsValidator
} = require('../validators/openFinanceValidator');

const router = express.Router();

// Todas as rotas de gerenciamento Open Finance exigem JWT
router.use(authenticateToken);

/**
 * @swagger
 * /api/v1/open-finance/connect-token:
 *   post:
 *     summary: Gerar Connect Token temporário da Pluggy para o widget Pluggy Connect
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.post('/connect-token', createConnectTokenValidator, (req, res, next) =>
  openFinanceController.createConnectToken(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections:
 *   get:
 *     summary: Listar conexões bancárias do usuário autenticado por contexto
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.get('/connections', listConnectionsValidator, (req, res, next) =>
  openFinanceController.listConnections(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections:
 *   post:
 *     summary: Registrar conexão bancária criada via Pluggy Connect e importar contas/saldos
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.post('/connections', registerConnectionValidator, (req, res, next) =>
  openFinanceController.registerConnection(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections/{id}:
 *   get:
 *     summary: Consultar detalhes de uma conexão bancária
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.get('/connections/:id', connectionIdValidator, (req, res, next) =>
  openFinanceController.getConnectionById(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections/{id}/sync:
 *   post:
 *     summary: Disparar sincronização manual de contas e saldos
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.post('/connections/:id/sync', connectionIdValidator, (req, res, next) =>
  openFinanceController.syncConnection(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections/{id}:
 *   delete:
 *     summary: Desconectar instituição financeira (preserva contas e histórico)
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.delete('/connections/:id', connectionIdValidator, (req, res, next) =>
  openFinanceController.disconnectConnection(req, res, next)
);

/**
 * @swagger
 * /api/v1/open-finance/connections/{id}/sync-logs:
 *   get:
 *     summary: Consultar histórico de sincronizações da conexão
 *     tags: [OpenFinance]
 *     security:
 *       - bearerAuth: []
 */
router.get('/connections/:id/sync-logs', syncLogsValidator, (req, res, next) =>
  openFinanceController.listSyncLogs(req, res, next)
);

module.exports = router;

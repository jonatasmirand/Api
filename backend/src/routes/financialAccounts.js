const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const financialAccountController = require('../controllers/financialAccountController');
const {
  listFinancialAccountsValidator,
  financialAccountIdValidator,
  createFinancialAccountValidator,
  updateFinancialAccountValidator
} = require('../validators/financialAccountValidator');

const router = express.Router();

// Todas as rotas de contas financeiras exigem autenticação JWT
router.use(authenticateToken);

/**
 * @swagger
 * /api/v1/financial-accounts:
 *   get:
 *     summary: Listar contas financeiras do usuário autenticado
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: context
 *         schema:
 *           type: string
 *           enum: [personal, business]
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [checking, savings, digital_wallet, cash, investment, other]
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [active, archived]
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Lista paginada de contas financeiras e resumo
 */
router.get('/', listFinancialAccountsValidator, (req, res, next) =>
  financialAccountController.list(req, res, next)
);

/**
 * @swagger
 * /api/v1/financial-accounts/{id}:
 *   get:
 *     summary: Consultar detalhes de uma conta financeira
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: query
 *         name: context
 *         schema:
 *           type: string
 *           enum: [personal, business]
 *     responses:
 *       200:
 *         description: Detalhes da conta financeira
 *       404:
 *         description: Conta financeira não encontrada
 */
router.get('/:id', financialAccountIdValidator, (req, res, next) =>
  financialAccountController.getById(req, res, next)
);

/**
 * @swagger
 * /api/v1/financial-accounts:
 *   post:
 *     summary: Cadastrar uma nova conta financeira
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, type, context]
 *             properties:
 *               name:
 *                 type: string
 *               type:
 *                 type: string
 *                 enum: [checking, savings, digital_wallet, cash, investment, other]
 *               context:
 *                 type: string
 *                 enum: [personal, business]
 *               institution:
 *                 type: string
 *               initial_balance:
 *                 type: number
 *               color:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       201:
 *         description: Conta financeira criada com sucesso
 */
router.post('/', createFinancialAccountValidator, (req, res, next) =>
  financialAccountController.create(req, res, next)
);

/**
 * @swagger
 * /api/v1/financial-accounts/{id}:
 *   put:
 *     summary: Atualizar informações de uma conta financeira
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Conta financeira atualizada com sucesso
 */
router.put('/:id', updateFinancialAccountValidator, (req, res, next) =>
  financialAccountController.update(req, res, next)
);

/**
 * @swagger
 * /api/v1/financial-accounts/{id}/archive:
 *   patch:
 *     summary: Arquivar uma conta financeira (exclusão lógica)
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Conta financeira arquivada com sucesso
 */
router.patch('/:id/archive', financialAccountIdValidator, (req, res, next) =>
  financialAccountController.archive(req, res, next)
);

/**
 * @swagger
 * /api/v1/financial-accounts/{id}/restore:
 *   patch:
 *     summary: Restaurar uma conta financeira arquivada
 *     tags: [FinancialAccounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Conta financeira restaurada com sucesso
 */
router.patch('/:id/restore', financialAccountIdValidator, (req, res, next) =>
  financialAccountController.restore(req, res, next)
);

module.exports = router;

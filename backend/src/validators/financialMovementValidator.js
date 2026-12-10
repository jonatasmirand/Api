const { body, param, query, validationResult } = require('express-validator');
const { FinancialMovement } = require('../models');

const MAX_AMOUNT = 9999999999999.99;

const isValidPositiveAmount = (value) => {
  if (typeof value === 'boolean' || value === null || value === '') return false;
  const normalized = typeof value === 'string' ? value.trim() : value;
  if (normalized === '') return false;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > MAX_AMOUNT) return false;
  const str = String(normalized);
  if (str.includes('.')) {
    const [, dec] = str.split('.');
    if (dec && dec.length > 2) return false;
  }
  return true;
};

const isDateOnly = (value) => {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
};

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Dados inválidos',
      details: errors.array()
    });
  }
  return next();
};

const listMovementsValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('type')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.TYPES)
    .withMessage('O tipo deve ser "income" ou "expense".'),
  query('status')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.STATUSES)
    .withMessage('Status inválido.'),
  query('dueFilter')
    .optional({ checkFalsy: true })
    .isIn(['overdue', 'due_today', 'upcoming', 'paid'])
    .withMessage('dueFilter inválido.'),
  query('sort')
    .optional({ checkFalsy: true })
    .isIn(['date_desc', 'due_asc'])
    .withMessage('sort deve ser "date_desc" ou "due_asc".'),
  query('financialAccountId').optional({ checkFalsy: true }).isInt({ min: 1 }).toInt(),
  query('categoryId').optional({ checkFalsy: true }).isInt({ min: 1 }).toInt(),
  query('dateFrom')
    .optional({ checkFalsy: true })
    .custom(isDateOnly)
    .withMessage('dateFrom deve estar no formato YYYY-MM-DD.'),
  query('dateTo')
    .optional({ checkFalsy: true })
    .custom(isDateOnly)
    .withMessage('dateTo deve estar no formato YYYY-MM-DD.'),
  query('search').optional().isString().trim().isLength({ max: 150 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  handleValidationErrors
];

const movementIdValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID do lançamento inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('scope')
    .optional({ checkFalsy: true })
    .isIn(['single', 'upcoming', 'all'])
    .withMessage('O escopo de exclusão deve ser "single", "upcoming" ou "all".'),
  handleValidationErrors
];

const createMovementValidator = [
  body('financial_account_id')
    .exists({ checkNull: true })
    .withMessage('A conta financeira é obrigatória.')
    .isInt({ min: 1 })
    .withMessage('Conta financeira inválida.')
    .toInt(),
  body('category_id')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .isInt({ min: 1 })
    .withMessage('Categoria inválida.')
    .toInt(),
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto financeiro é obrigatório.')
    .isIn(FinancialMovement.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('type')
    .exists({ checkNull: true })
    .withMessage('O tipo do lançamento é obrigatório.')
    .isIn(FinancialMovement.TYPES)
    .withMessage('O tipo deve ser "income" ou "expense".'),
  body('description')
    .exists({ checkNull: true })
    .withMessage('A descrição é obrigatória.')
    .isString()
    .trim()
    .isLength({ min: 2, max: 150 })
    .withMessage('A descrição deve ter entre 2 e 150 caracteres.'),
  body('amount')
    .exists({ checkNull: true })
    .withMessage('O valor é obrigatório.')
    .custom(isValidPositiveAmount)
    .withMessage('O valor deve ser numérico, maior que zero e com até 2 casas decimais.'),
  body('movement_date')
    .exists({ checkNull: true })
    .withMessage('A data do lançamento é obrigatória.')
    .custom(isDateOnly)
    .withMessage('A data deve estar no formato YYYY-MM-DD.'),
  body('status')
    .optional()
    .isIn(['paid', 'pending'])
    .withMessage('O status inicial deve ser "paid" ou "pending".'),
  body('notes')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 1000 }),
  body('counterparty')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 120 })
    .withMessage('O fornecedor/cliente deve ter no máximo 120 caracteres.'),
  body('total_installments')
    .optional({ nullable: true })
    .isInt({ min: 1, max: 120 })
    .withMessage('A quantidade de parcelas deve ser um número inteiro entre 1 e 120.')
    .toInt(),
  body('installment_value_mode')
    .optional({ checkFalsy: true })
    .isIn(['per_installment', 'total'])
    .withMessage('O modo de valor das parcelas deve ser "per_installment" ou "total".'),
  handleValidationErrors
];

const updateMovementValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID do lançamento inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.CONTEXTS),
  body('financial_account_id').optional().isInt({ min: 1 }).toInt(),
  body('category_id')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .isInt({ min: 1 })
    .toInt(),
  body('type').optional().isIn(FinancialMovement.TYPES),
  body('description').optional().isString().trim().isLength({ min: 2, max: 150 }),
  body('amount')
    .optional()
    .custom(isValidPositiveAmount)
    .withMessage('O valor deve ser numérico, maior que zero e com até 2 casas decimais.'),
  body('movement_date')
    .optional()
    .custom(isDateOnly)
    .withMessage('A data deve estar no formato YYYY-MM-DD.'),
  body('status').optional().isIn(FinancialMovement.STATUSES),
  body('notes')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 1000 }),
  body('counterparty')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 120 })
    .withMessage('O fornecedor/cliente deve ter no máximo 120 caracteres.'),
  body('total_installments')
    .optional({ nullable: true })
    .isInt({ min: 1, max: 120 })
    .withMessage('A quantidade de parcelas deve ser um número inteiro entre 1 e 120.')
    .toInt(),
  body('installment_value_mode')
    .optional({ checkFalsy: true })
    .isIn(['per_installment', 'total'])
    .withMessage('O modo de valor das parcelas deve ser "per_installment" ou "total".'),
  handleValidationErrors
];

const updateStatusValidator = [
  param('id').isInt({ min: 1 }).toInt(),
  query('context').optional({ checkFalsy: true }).isIn(FinancialMovement.CONTEXTS),
  body('status')
    .exists({ checkNull: true })
    .isIn(FinancialMovement.STATUSES)
    .withMessage('Status deve ser "paid", "pending" ou "canceled".'),
  body('financial_account_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  handleValidationErrors
];

module.exports = {
  listMovementsValidator,
  movementIdValidator,
  createMovementValidator,
  updateMovementValidator,
  updateStatusValidator
};

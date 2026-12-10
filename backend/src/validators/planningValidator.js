const { body, param, query, validationResult } = require('express-validator');
const { Budget, FinancialGoal } = require('../models');

const MAX_AMOUNT = 9999999999999.99;

const isMonetary = (value, { allowZero = false, allowNegative = false } = {}) => {
  if (typeof value === 'boolean' || value === null || value === '' || value === undefined) return false;
  const normalized = typeof value === 'string' ? value.trim() : value;
  if (normalized === '') return false;
  const num = Number(normalized);
  if (!Number.isFinite(num) || Math.abs(num) > MAX_AMOUNT) return false;
  if (!allowNegative && num < 0) return false;
  if (!allowZero && num === 0) return false;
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

const isHexColor = (value) => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim());

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Dados inválidos.',
      details: errors.array()
    });
  }
  return next();
};

const overviewValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('year')
    .optional({ checkFalsy: true })
    .isInt({ min: 2000, max: 2100 })
    .withMessage('Ano inválido.')
    .toInt(),
  query('month')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 12 })
    .withMessage('Mês deve estar entre 1 e 12.')
    .toInt(),
  handleValidationErrors
];

const forecastValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('months')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 12 })
    .withMessage('O horizonte de projeção deve ser entre 1 e 12 meses.')
    .toInt(),
  handleValidationErrors
];

const createBudgetValidator = [
  body('context')
    .exists({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('category_id')
    .exists({ checkNull: true })
    .withMessage('A categoria de despesa é obrigatória.')
    .isInt({ min: 1 })
    .withMessage('Categoria inválida.')
    .toInt(),
  body('year')
    .exists({ checkNull: true })
    .isInt({ min: 2000, max: 2100 })
    .withMessage('Ano inválido.')
    .toInt(),
  body('month')
    .exists({ checkNull: true })
    .isInt({ min: 1, max: 12 })
    .withMessage('Mês deve estar entre 1 e 12.')
    .toInt(),
  body('planned_amount')
    .exists({ checkNull: true })
    .custom((val) => isMonetary(val, { allowZero: false, allowNegative: false }))
    .withMessage('O limite planejado deve ser um valor positivo com até 2 casas decimais.'),
  body('notes')
    .optional({ nullable: true })
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage('As observações podem ter no máximo 255 caracteres.'),
  handleValidationErrors
];

const updateBudgetValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID do orçamento inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('planned_amount')
    .optional()
    .custom((val) => isMonetary(val, { allowZero: false, allowNegative: false }))
    .withMessage('O limite planejado deve ser um valor positivo com até 2 casas decimais.'),
  body('notes')
    .optional({ nullable: true })
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage('As observações podem ter no máximo 255 caracteres.'),
  handleValidationErrors
];

const copyPreviousBudgetsValidator = [
  body('context')
    .exists({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('year')
    .exists({ checkNull: true })
    .isInt({ min: 2000, max: 2100 })
    .withMessage('Ano inválido.')
    .toInt(),
  body('month')
    .exists({ checkNull: true })
    .isInt({ min: 1, max: 12 })
    .withMessage('Mês deve estar entre 1 e 12.')
    .toInt(),
  handleValidationErrors
];

const resourceIdValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Budget.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

const createGoalValidator = [
  body('context')
    .exists({ checkFalsy: true })
    .isIn(FinancialGoal.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('name')
    .exists({ checkFalsy: true })
    .isString()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('O nome da meta deve ter entre 2 e 120 caracteres.'),
  body('description')
    .optional({ nullable: true })
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage('A descrição pode ter no máximo 255 caracteres.'),
  body('target_amount')
    .exists({ checkNull: true })
    .custom((val) => isMonetary(val, { allowZero: false, allowNegative: false }))
    .withMessage('O valor alvo deve ser positivo com até 2 casas decimais.'),
  body('current_amount')
    .optional({ nullable: true })
    .custom((val) => val === null || isMonetary(val, { allowZero: true, allowNegative: false }))
    .withMessage('O valor atual deve ser maior ou igual a zero.'),
  body('target_date')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .custom(isDateOnly)
    .withMessage('A data alvo deve estar no formato YYYY-MM-DD.'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .custom(isHexColor)
    .withMessage('A cor deve estar no formato hexadecimal (#RRGGBB).'),
  handleValidationErrors
];

const updateGoalValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID da meta inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialGoal.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('O nome da meta deve ter entre 2 e 120 caracteres.'),
  body('description')
    .optional({ nullable: true })
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage('A descrição pode ter no máximo 255 caracteres.'),
  body('target_amount')
    .optional()
    .custom((val) => isMonetary(val, { allowZero: false, allowNegative: false }))
    .withMessage('O valor alvo deve ser positivo com até 2 casas decimais.'),
  body('current_amount')
    .optional()
    .custom((val) => isMonetary(val, { allowZero: true, allowNegative: false }))
    .withMessage('O valor atual deve ser maior ou igual a zero.'),
  body('target_date')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .custom(isDateOnly)
    .withMessage('A data alvo deve estar no formato YYYY-MM-DD.'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((v) => (v === '' ? null : v))
    .if((v) => v !== null)
    .custom(isHexColor)
    .withMessage('A cor deve estar no formato hexadecimal (#RRGGBB).'),
  body('status')
    .optional()
    .isIn(FinancialGoal.STATUSES)
    .withMessage('Status da meta inválido.'),
  handleValidationErrors
];

const contributeGoalValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID da meta inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialGoal.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('amount')
    .exists({ checkNull: true })
    .custom((val) => isMonetary(val, { allowZero: false, allowNegative: true }))
    .withMessage('O valor do aporte/resgate deve ser diferente de zero com até 2 casas decimais.'),
  handleValidationErrors
];

module.exports = {
  overviewValidator,
  forecastValidator,
  createBudgetValidator,
  updateBudgetValidator,
  copyPreviousBudgetsValidator,
  resourceIdValidator,
  createGoalValidator,
  updateGoalValidator,
  contributeGoalValidator
};

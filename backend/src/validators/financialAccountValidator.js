const { body, param, query, validationResult } = require('express-validator');
const { FinancialAccount } = require('../models');

const MAX_BALANCE = 9999999999999.99;

const isValidMonetaryValue = (value) => {
  if (typeof value === 'boolean' || value === null || value === '') {
    return false;
  }

  const normalized = typeof value === 'string' ? value.trim() : value;
  if (normalized === '') {
    return false;
  }

  const numericValue = Number(normalized);
  if (!Number.isFinite(numericValue)) {
    return false;
  }

  if (numericValue < 0 || numericValue > MAX_BALANCE) {
    return false;
  }

  const strValue = String(normalized);
  if (strValue.includes('.')) {
    const [, decimals] = strValue.split('.');
    if (decimals && decimals.length > 2) {
      return false;
    }
  }

  return true;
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

const listFinancialAccountsValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('type')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.TYPES)
    .withMessage('Tipo de conta inválido.'),
  query('status')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.STATUSES)
    .withMessage('O status deve ser "active" ou "archived".'),
  query('origin')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.ORIGINS)
    .withMessage('A origem deve ser "manual" ou "open_finance".'),
  query('search')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 100 })
    .withMessage('A busca deve ter no máximo 100 caracteres.'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('O parâmetro "page" deve ser um inteiro maior ou igual a 1.')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('O parâmetro "limit" deve ser um inteiro entre 1 e 100.')
    .toInt(),
  handleValidationErrors
];

const financialAccountIdValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('O identificador da conta deve ser um inteiro positivo.')
    .toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

const createFinancialAccountValidator = [
  body('name')
    .exists({ checkNull: true })
    .withMessage('O nome da conta é obrigatório.')
    .isString()
    .withMessage('O nome da conta deve ser um texto válido.')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('O nome da conta deve ter entre 2 e 100 caracteres.'),
  body('type')
    .exists({ checkNull: true })
    .withMessage('O tipo de conta é obrigatório.')
    .isIn(FinancialAccount.TYPES)
    .withMessage('Tipo de conta inválido.'),
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto da conta é obrigatório.')
    .isIn(FinancialAccount.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('institution')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 100 })
    .withMessage('A instituição financeira deve ter no máximo 100 caracteres.'),
  body('initial_balance')
    .optional()
    .custom(isValidMonetaryValue)
    .withMessage('O saldo inicial deve ser um número válido, não negativo e com até 2 casas decimais.'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 20 })
    .withMessage('A cor deve ter no máximo 20 caracteres.')
    .matches(/^(#[0-9A-Fa-f]{3,8}|[a-zA-Z0-9_-]{2,20})$/)
    .withMessage('Formato de cor inválido. Utilize um código hexadecimal (ex.: #2E9658).'),
  body('description')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('A descrição deve ter no máximo 1000 caracteres.'),
  body('status')
    .not()
    .exists()
    .withMessage('O status não pode ser definido manualmente no cadastro.'),
  handleValidationErrors
];

const updateFinancialAccountValidator = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('O identificador da conta deve ser um inteiro positivo.')
    .toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialAccount.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('name')
    .optional()
    .isString()
    .withMessage('O nome da conta deve ser um texto válido.')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('O nome da conta deve ter entre 2 e 100 caracteres.'),
  body('type')
    .optional()
    .isIn(FinancialAccount.TYPES)
    .withMessage('Tipo de conta inválido.'),
  body('institution')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 100 })
    .withMessage('A instituição financeira deve ter no máximo 100 caracteres.'),
  body('initial_balance')
    .optional()
    .custom(isValidMonetaryValue)
    .withMessage('O saldo inicial deve ser um número válido, não negativo e com até 2 casas decimais.'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 20 })
    .withMessage('A cor deve ter no máximo 20 caracteres.')
    .matches(/^(#[0-9A-Fa-f]{3,8}|[a-zA-Z0-9_-]{2,20})$/)
    .withMessage('Formato de cor inválido. Utilize um código hexadecimal (ex.: #2E9658).'),
  body('description')
    .optional({ nullable: true })
    .customSanitizer((value) => (typeof value === 'string' && value.trim() === '' ? null : value))
    .if((value) => value !== null)
    .isString()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('A descrição deve ter no máximo 1000 caracteres.'),
  body('status')
    .not()
    .exists()
    .withMessage('Use os endpoints de arquivamento ou restauração para alterar o status da conta.'),
  handleValidationErrors
];

module.exports = {
  listFinancialAccountsValidator,
  financialAccountIdValidator,
  createFinancialAccountValidator,
  updateFinancialAccountValidator
};

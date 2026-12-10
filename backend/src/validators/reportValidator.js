const { query, validationResult } = require('express-validator');
const { FinancialMovement } = require('../models');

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
      message: 'Parâmetros inválidos para o relatório.',
      details: errors.array()
    });
  }
  return next();
};

const reportFilterValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('dateFrom')
    .optional({ checkFalsy: true })
    .custom(isDateOnly)
    .withMessage('dateFrom deve estar no formato YYYY-MM-DD.'),
  query('dateTo')
    .optional({ checkFalsy: true })
    .custom(isDateOnly)
    .withMessage('dateTo deve estar no formato YYYY-MM-DD.'),
  query('financialAccountId')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('Conta financeira inválida.')
    .toInt(),
  query('status')
    .optional({ checkFalsy: true })
    .isIn(['all', 'paid', 'pending'])
    .withMessage('Status deve ser "all", "paid" ou "pending".'),
  handleValidationErrors
];

module.exports = {
  reportFilterValidator
};

const { query, validationResult } = require('express-validator');
const { FinancialMovement } = require('../models');

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Parâmetros inválidos para o dashboard.',
      details: errors.array()
    });
  }
  return next();
};

const dashboardSummaryValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(FinancialMovement.CONTEXTS)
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

module.exports = {
  dashboardSummaryValidator
};

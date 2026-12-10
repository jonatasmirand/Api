const { body, param, query, validationResult } = require('express-validator');
const { BankConnection } = require('../models');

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

const createConnectTokenValidator = [
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto financeiro é obrigatório.')
    .isIn(BankConnection.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('connectionId')
    .optional({ nullable: true })
    .custom((value) => {
      if (value === undefined || value === null || value === '') return true;
      return typeof value === 'string' || Number.isInteger(value);
    })
    .withMessage('connectionId inválido.'),
  handleValidationErrors
];

const listConnectionsValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(BankConnection.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('includeDisconnected')
    .optional()
    .isBoolean()
    .withMessage('includeDisconnected deve ser booleano.')
    .toBoolean(),
  handleValidationErrors
];

const registerConnectionValidator = [
  body('externalItemId')
    .exists({ checkNull: true })
    .withMessage('O identificador do item bancário (externalItemId) é obrigatório.')
    .isString()
    .trim()
    .isLength({ min: 3, max: 120 })
    .withMessage('externalItemId inválido.'),
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto financeiro é obrigatório.')
    .isIn(BankConnection.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

const connectionIdValidator = [
  param('id')
    .isString()
    .trim()
    .isLength({ min: 1, max: 64 })
    .withMessage('Identificador de conexão inválido.'),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(BankConnection.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

const syncLogsValidator = [
  ...connectionIdValidator.slice(0, -1),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  handleValidationErrors
];

module.exports = {
  createConnectTokenValidator,
  listConnectionsValidator,
  registerConnectionValidator,
  connectionIdValidator,
  syncLogsValidator
};

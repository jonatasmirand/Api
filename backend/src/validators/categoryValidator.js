const { body, param, query, validationResult } = require('express-validator');
const { Category } = require('../models');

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

const listCategoriesValidator = [
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Category.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  query('type')
    .optional({ checkFalsy: true })
    .isIn(Category.TYPES)
    .withMessage('O tipo deve ser "income" ou "expense".'),
  query('status')
    .optional({ checkFalsy: true })
    .isIn(Category.STATUSES)
    .withMessage('O status deve ser "active" ou "archived".'),
  query('search').optional().isString().trim().isLength({ max: 80 }),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  handleValidationErrors
];

const categoryIdValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID de categoria inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Category.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

const createCategoryValidator = [
  body('name')
    .exists({ checkNull: true })
    .withMessage('O nome da categoria é obrigatório.')
    .isString()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('O nome da categoria deve ter entre 2 e 80 caracteres.'),
  body('type')
    .exists({ checkNull: true })
    .withMessage('O tipo da categoria é obrigatório.')
    .isIn(Category.TYPES)
    .withMessage('O tipo deve ser "income" ou "expense".'),
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto da categoria é obrigatório.')
    .isIn(Category.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .matches(/^(#[0-9A-Fa-f]{3,8}|[a-zA-Z0-9_-]{2,20})$/)
    .withMessage('Formato de cor inválido.'),
  body('description')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 255 })
    .withMessage('A descrição deve ter no máximo 255 caracteres.'),
  handleValidationErrors
];

const updateCategoryValidator = [
  param('id').isInt({ min: 1 }).withMessage('ID de categoria inválido.').toInt(),
  query('context')
    .optional({ checkFalsy: true })
    .isIn(Category.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('O nome da categoria deve ter entre 2 e 80 caracteres.'),
  body('type')
    .optional()
    .isIn(Category.TYPES)
    .withMessage('O tipo deve ser "income" ou "expense".'),
  body('color')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .matches(/^(#[0-9A-Fa-f]{3,8}|[a-zA-Z0-9_-]{2,20})$/)
    .withMessage('Formato de cor inválido.'),
  body('description')
    .optional({ nullable: true })
    .customSanitizer((v) => (typeof v === 'string' && v.trim() === '' ? null : v))
    .if((v) => v !== null)
    .isString()
    .trim()
    .isLength({ max: 255 }),
  handleValidationErrors
];

const seedDefaultsValidator = [
  body('context')
    .exists({ checkNull: true })
    .withMessage('O contexto é obrigatório.')
    .isIn(Category.CONTEXTS)
    .withMessage('O contexto deve ser "personal" ou "business".'),
  handleValidationErrors
];

module.exports = {
  listCategoriesValidator,
  categoryIdValidator,
  createCategoryValidator,
  updateCategoryValidator,
  seedDefaultsValidator
};

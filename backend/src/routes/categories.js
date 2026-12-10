const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const categoryController = require('../controllers/categoryController');
const {
  listCategoriesValidator,
  categoryIdValidator,
  createCategoryValidator,
  updateCategoryValidator,
  seedDefaultsValidator
} = require('../validators/categoryValidator');

const router = express.Router();

router.use(authenticateToken);

router.get('/', listCategoriesValidator, (req, res, next) =>
  categoryController.list(req, res, next)
);
router.post('/seed-defaults', seedDefaultsValidator, (req, res, next) =>
  categoryController.seedDefaults(req, res, next)
);
router.post('/', createCategoryValidator, (req, res, next) =>
  categoryController.create(req, res, next)
);
router.put('/:id', updateCategoryValidator, (req, res, next) =>
  categoryController.update(req, res, next)
);
router.patch('/:id/archive', categoryIdValidator, (req, res, next) =>
  categoryController.archive(req, res, next)
);
router.patch('/:id/restore', categoryIdValidator, (req, res, next) =>
  categoryController.restore(req, res, next)
);

module.exports = router;

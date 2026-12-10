const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const financialMovementController = require('../controllers/financialMovementController');
const {
  listMovementsValidator,
  movementIdValidator,
  createMovementValidator,
  updateMovementValidator,
  updateStatusValidator
} = require('../validators/financialMovementValidator');

const router = express.Router();

router.use(authenticateToken);

router.get('/', listMovementsValidator, (req, res, next) =>
  financialMovementController.list(req, res, next)
);
router.get('/:id', movementIdValidator, (req, res, next) =>
  financialMovementController.getById(req, res, next)
);
router.post('/', createMovementValidator, (req, res, next) =>
  financialMovementController.create(req, res, next)
);
router.put('/:id', updateMovementValidator, (req, res, next) =>
  financialMovementController.update(req, res, next)
);
router.patch('/:id/status', updateStatusValidator, (req, res, next) =>
  financialMovementController.updateStatus(req, res, next)
);
router.delete('/:id', movementIdValidator, (req, res, next) =>
  financialMovementController.delete(req, res, next)
);

module.exports = router;

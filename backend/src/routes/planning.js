const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const planningController = require('../controllers/planningController');
const {
  overviewValidator,
  forecastValidator,
  createBudgetValidator,
  updateBudgetValidator,
  copyPreviousBudgetsValidator,
  resourceIdValidator,
  createGoalValidator,
  updateGoalValidator,
  contributeGoalValidator
} = require('../validators/planningValidator');

const router = express.Router();

router.use(authenticateToken);

// Visão consolidada (orçamentos + despesas reais + metas)
router.get('/overview', overviewValidator, (req, res, next) =>
  planningController.getOverview(req, res, next)
);

// Projeção futura de fluxo de caixa e linha de base da reserva de emergência
router.get('/forecast', forecastValidator, (req, res, next) =>
  planningController.getForecast(req, res, next)
);

// Orçamentos mensais por categoria
router.post('/budgets/copy-previous', copyPreviousBudgetsValidator, (req, res, next) =>
  planningController.copyPreviousBudgets(req, res, next)
);
router.post('/budgets', createBudgetValidator, (req, res, next) =>
  planningController.createBudget(req, res, next)
);
router.put('/budgets/:id', updateBudgetValidator, (req, res, next) =>
  planningController.updateBudget(req, res, next)
);
router.delete('/budgets/:id', resourceIdValidator, (req, res, next) =>
  planningController.deleteBudget(req, res, next)
);

// Metas financeiras / reserva de emergência
router.post('/goals', createGoalValidator, (req, res, next) =>
  planningController.createGoal(req, res, next)
);
router.put('/goals/:id', updateGoalValidator, (req, res, next) =>
  planningController.updateGoal(req, res, next)
);
router.patch('/goals/:id/contribute', contributeGoalValidator, (req, res, next) =>
  planningController.contributeGoal(req, res, next)
);
router.delete('/goals/:id', resourceIdValidator, (req, res, next) =>
  planningController.deleteGoal(req, res, next)
);

module.exports = router;

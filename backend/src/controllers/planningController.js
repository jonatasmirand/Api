const { planningService } = require('../services/planningService');

class PlanningController {
  async getOverview(req, res, next) {
    try {
      const data = await planningService.getOverview(req.user.userId, {
        context: req.query.context,
        year: req.query.year,
        month: req.query.month
      });
      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  }

  async getForecast(req, res, next) {
    try {
      const data = await planningService.getForecast(req.user.userId, {
        context: req.query.context,
        months: req.query.months
      });
      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  }

  async createBudget(req, res, next) {
    try {
      const data = await planningService.createBudget(req.user.userId, req.body);
      return res.status(201).json({
        message: 'Orçamento definido com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async updateBudget(req, res, next) {
    try {
      const data = await planningService.updateBudget(
        req.user.userId,
        req.params.id,
        req.body,
        req.query.context
      );
      return res.json({
        message: 'Orçamento atualizado com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async deleteBudget(req, res, next) {
    try {
      const data = await planningService.deleteBudget(
        req.user.userId,
        req.params.id,
        req.query.context
      );
      return res.json({
        message: 'Orçamento removido com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async copyPreviousBudgets(req, res, next) {
    try {
      const data = await planningService.copyFromPreviousMonth(req.user.userId, req.body);
      return res.status(201).json({
        message:
          data.copied_count > 0
            ? `${data.copied_count} orçamento(s) copiado(s) do mês anterior.`
            : 'Todas as categorias do mês anterior já possuem orçamento neste mês.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async createGoal(req, res, next) {
    try {
      const data = await planningService.createGoal(req.user.userId, req.body);
      return res.status(201).json({
        message: 'Meta financeira criada com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async updateGoal(req, res, next) {
    try {
      const data = await planningService.updateGoal(
        req.user.userId,
        req.params.id,
        req.body,
        req.query.context
      );
      return res.json({
        message: 'Meta financeira atualizada com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async contributeGoal(req, res, next) {
    try {
      const data = await planningService.contributeGoal(
        req.user.userId,
        req.params.id,
        req.body.amount,
        req.query.context
      );
      return res.json({
        message:
          Number(req.body.amount) > 0
            ? 'Aporte registrado com sucesso.'
            : 'Resgate registrado com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }

  async deleteGoal(req, res, next) {
    try {
      const data = await planningService.deleteGoal(
        req.user.userId,
        req.params.id,
        req.query.context
      );
      return res.json({
        message: 'Meta financeira removida com sucesso.',
        data
      });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new PlanningController();

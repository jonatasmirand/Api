const { financialMovementService } = require('../services/financialMovementService');
const { ServiceError } = require('../services/financialAccountService');

const handleError = (error, res, next) => {
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      error: error.errorType,
      message: error.message
    });
  }
  return next(error);
};

class FinancialMovementController {
  async list(req, res, next) {
    try {
      const result = await financialMovementService.listByUser(req.user.userId, req.query);
      return res.json({
        success: true,
        data: result.movements,
        pagination: result.pagination,
        summary: result.summary
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async getById(req, res, next) {
    try {
      const movement = await financialMovementService.getById(
        req.user.userId,
        req.params.id,
        req.query.context
      );
      return res.json({
        success: true,
        data: { movement }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async create(req, res, next) {
    try {
      const result = await financialMovementService.create(req.user.userId, req.body);
      const isInstallment = result.total_installments > 1;
      return res.status(201).json({
        success: true,
        message: isInstallment
          ? `Despesa parcelada em ${result.total_installments}x registrada com sucesso.`
          : 'Lançamento financeiro criado com sucesso.',
        data: isInstallment
          ? {
              movement: result.movement,
              movements: result.movements,
              installment_group_id: result.installment_group_id,
              total_installments: result.total_installments
            }
          : { movement: result.movement }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async update(req, res, next) {
    try {
      const movement = await financialMovementService.update(
        req.user.userId,
        req.params.id,
        req.body,
        req.query.context
      );
      return res.json({
        success: true,
        message: 'Lançamento financeiro atualizado com sucesso.',
        data: { movement }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const movement = await financialMovementService.updateStatus(
        req.user.userId,
        req.params.id,
        req.body.status,
        req.query.context,
        req.body.financial_account_id || null
      );
      return res.json({
        success: true,
        message: 'Status do lançamento atualizado com sucesso.',
        data: { movement }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async delete(req, res, next) {
    try {
      const result = await financialMovementService.delete(
        req.user.userId,
        req.params.id,
        req.query.context,
        req.query.scope || 'single'
      );
      return res.json({
        success: true,
        message:
          result.deleted_count > 1
            ? `${result.deleted_count} parcelas excluídas com sucesso.`
            : 'Lançamento financeiro excluído com sucesso.',
        data: result
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }
}

module.exports = new FinancialMovementController();

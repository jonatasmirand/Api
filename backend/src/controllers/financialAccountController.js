const { financialAccountService, ServiceError } = require('../services/financialAccountService');

const handleControllerError = (error, res, next) => {
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      error: error.errorType,
      message: error.message
    });
  }
  return next(error);
};

class FinancialAccountController {
  async list(req, res, next) {
    try {
      const result = await financialAccountService.listByUser(req.user.userId, req.query);

      return res.json({
        success: true,
        data: result.accounts,
        pagination: result.pagination,
        summary: result.summary
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async getById(req, res, next) {
    try {
      const account = await financialAccountService.getById(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        data: { account }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async create(req, res, next) {
    try {
      const account = await financialAccountService.create(req.user.userId, req.body);

      return res.status(201).json({
        success: true,
        message: 'Conta financeira criada com sucesso.',
        data: { account }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async update(req, res, next) {
    try {
      const account = await financialAccountService.update(
        req.user.userId,
        req.params.id,
        req.body,
        req.query.context
      );

      return res.json({
        success: true,
        message: 'Conta financeira atualizada com sucesso.',
        data: { account }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async archive(req, res, next) {
    try {
      const account = await financialAccountService.archive(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        message: 'Conta financeira arquivada com sucesso.',
        data: { account }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async restore(req, res, next) {
    try {
      const account = await financialAccountService.restore(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        message: 'Conta financeira restaurada com sucesso.',
        data: { account }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }
}

module.exports = new FinancialAccountController();

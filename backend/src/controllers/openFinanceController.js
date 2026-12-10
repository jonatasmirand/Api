const { bankConnectionService } = require('../services/bankConnectionService');
const { ServiceError } = require('../services/financialAccountService');
const { PluggyApiError } = require('../integrations/openFinance/pluggy/PluggyClient');

const handleControllerError = (error, res, next) => {
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      error: error.errorType,
      message: error.message
    });
  }
  if (error instanceof PluggyApiError) {
    return res.status(error.statusCode || 502).json({
      error: error.code || 'PLUGGY_API_ERROR',
      message: error.message
    });
  }
  return next(error);
};

class OpenFinanceController {
  async createConnectToken(req, res, next) {
    try {
      const data = await bankConnectionService.createConnectToken(req.user.userId, {
        context: req.body.context,
        connectionId: req.body.connectionId
      });

      return res.json({
        success: true,
        data
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async listConnections(req, res, next) {
    try {
      const connections = await bankConnectionService.listConnections(req.user.userId, {
        context: req.query.context,
        includeDisconnected: Boolean(req.query.includeDisconnected)
      });

      return res.json({
        success: true,
        data: connections
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async getConnectionById(req, res, next) {
    try {
      const connection = await bankConnectionService.getConnectionById(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        data: { connection }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async registerConnection(req, res, next) {
    try {
      const result = await bankConnectionService.registerConnection(req.user.userId, {
        externalItemId: req.body.externalItemId,
        context: req.body.context
      });

      return res.status(201).json({
        success: true,
        message: 'Instituição bancária conectada e contas sincronizadas com sucesso.',
        data: result
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async syncConnection(req, res, next) {
    try {
      const result = await bankConnectionService.syncManual(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        message: 'Contas e saldos sincronizados com sucesso.',
        data: result
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async disconnectConnection(req, res, next) {
    try {
      const connection = await bankConnectionService.disconnectConnection(
        req.user.userId,
        req.params.id,
        req.query.context
      );

      return res.json({
        success: true,
        message: 'Instituição desconectada com sucesso. O histórico das contas foi preservado.',
        data: { connection }
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }

  async listSyncLogs(req, res, next) {
    try {
      const result = await bankConnectionService.listSyncLogs(
        req.user.userId,
        req.params.id,
        req.query.context,
        {
          page: req.query.page,
          limit: req.query.limit
        }
      );

      return res.json({
        success: true,
        data: result.logs,
        pagination: result.pagination
      });
    } catch (error) {
      return handleControllerError(error, res, next);
    }
  }
}

module.exports = new OpenFinanceController();

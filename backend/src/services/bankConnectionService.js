const { Op } = require('sequelize');
const { BankConnection, BankSyncLog, FinancialAccount } = require('../models');
const { getBankingProvider } = require('../integrations/openFinance/BankingProviderFactory');
const openFinanceConfig = require('../config/openFinance');
const { ServiceError } = require('./financialAccountService');
const { bankSyncService } = require('./bankSyncService');

function buildClientUserId(userId, context) {
  return `fingestao:${userId}:${context}`;
}

function parseClientUserId(clientUserId) {
  if (!clientUserId || typeof clientUserId !== 'string') return null;
  const parts = clientUserId.split(':');
  if (parts.length !== 3 || parts[0] !== 'fingestao') return null;
  const parsedUserId = parseInt(parts[1], 10);
  const parsedContext = parts[2];
  if (!Number.isInteger(parsedUserId) || !['personal', 'business'].includes(parsedContext)) {
    return null;
  }
  return { userId: parsedUserId, context: parsedContext };
}

class BankConnectionService {
  async findOwnedConnection(userId, connectionIdentifier, context) {
    const isNumeric = /^\d+$/.test(String(connectionIdentifier));
    const where = {
      user_id: userId,
      ...(isNumeric
        ? { id: parseInt(connectionIdentifier, 10) }
        : { id_code: String(connectionIdentifier) })
    };

    if (context) {
      where.context = context;
    }

    const connection = await BankConnection.findOne({ where });
    if (!connection) {
      throw new ServiceError('Conexão bancária não encontrada.', 404, 'Not found');
    }

    return connection;
  }

  /**
   * Gera um Connect Token de curta duração (30 min) na Pluggy para iniciar ou renovar conexão.
   */
  async createConnectToken(userId, { context, connectionId, providerName = 'pluggy' }) {
    const provider = getBankingProvider(providerName);
    let targetExternalItemId = undefined;

    if (connectionId) {
      const existing = await this.findOwnedConnection(userId, connectionId, context);
      if (existing.status === 'disconnected') {
        throw new ServiceError(
          'Não é possível renovar uma conexão desconectada. Inicie uma nova conexão.',
          400,
          'Connection disconnected'
        );
      }
      targetExternalItemId = existing.external_item_id;
    }

    const clientUserId = buildClientUserId(userId, context);
    const tokenResult = await provider.createConnectToken({
      clientUserId,
      itemId: targetExternalItemId,
      webhookUrl: openFinanceConfig.pluggy.webhookUrl || undefined,
      avoidDuplicates: true
    });

    return {
      connectToken: tokenResult.connectToken,
      expiresInSeconds: tokenResult.expiresInSeconds,
      context,
      provider: provider.providerName,
      updateItemId: targetExternalItemId || null
    };
  }

  /**
   * Registra (ou atualiza) uma BankConnection após o usuário concluir o fluxo no Pluggy Connect
   * e dispara a importação imediata de contas e saldos.
   */
  async registerConnection(userId, { externalItemId, context, providerName = 'pluggy' }) {
    const provider = getBankingProvider(providerName);
    const item = await provider.getItem(externalItemId);

    if (!item) {
      throw new ServiceError(
        'Não foi possível localizar o item bancário informado no provedor.',
        404,
        'Item not found'
      );
    }

    // Proteção anti-IDOR: se o provedor retornou clientUserId, exige correspondência exata com o usuário autenticado
    if (item.clientUserId) {
      const parsed = parseClientUserId(item.clientUserId);
      if (parsed && parsed.userId !== userId) {
        throw new ServiceError(
          'Este item bancário pertence a outro usuário e não pode ser vinculado à sua conta.',
          403,
          'Forbidden'
        );
      }
    }

    // Impede que um external_item_id já vinculado a outro usuário seja apropriado
    const existingByExternal = await BankConnection.findOne({
      where: {
        provider: provider.providerName,
        external_item_id: item.externalItemId
      }
    });

    if (existingByExternal && existingByExternal.user_id !== userId) {
      throw new ServiceError(
        'Esta conexão bancária já está vinculada a outro usuário.',
        403,
        'Forbidden'
      );
    }

    if (existingByExternal && existingByExternal.context !== context) {
      throw new ServiceError(
        'Esta conexão bancária já está vinculada ao outro contexto financeiro (Pessoal/Empresarial).',
        409,
        'Context conflict'
      );
    }

    let connection = existingByExternal;
    if (connection) {
      await connection.update({
        institution_id: item.institutionId || connection.institution_id,
        institution_name: item.institutionName || connection.institution_name,
        institution_logo_url: item.institutionLogoUrl || connection.institution_logo_url,
        status: item.status,
        provider_status: item.providerStatus,
        execution_status: item.executionStatus,
        consent_expires_at: item.consentExpiresAt,
        last_error_code: item.lastErrorCode,
        last_error_message: item.lastErrorMessage,
        disconnected_at: null
      });
    } else {
      connection = await BankConnection.create({
        user_id: userId,
        context,
        provider: provider.providerName,
        external_item_id: item.externalItemId,
        institution_id: item.institutionId,
        institution_name: item.institutionName,
        institution_logo_url: item.institutionLogoUrl,
        status: item.status,
        provider_status: item.providerStatus,
        execution_status: item.executionStatus,
        consent_expires_at: item.consentExpiresAt,
        last_error_code: item.lastErrorCode,
        last_error_message: item.lastErrorMessage
      });
    }

    // Importa contas e saldos imediatamente (Etapa 3)
    const syncResult = await bankSyncService.syncConnectionAccounts(connection, {
      triggerType: 'initial',
      triggerProviderRefresh: false,
      bypassCooldown: true
    });

    return {
      connection: syncResult.connection,
      accounts: syncResult.accounts,
      stats: syncResult.stats
    };
  }

  async listConnections(userId, { context, includeDisconnected = false } = {}) {
    const where = { user_id: userId };
    if (context) {
      where.context = context;
    }
    if (!includeDisconnected) {
      where.status = { [Op.ne]: 'disconnected' };
    }

    const connections = await BankConnection.findAll({
      where,
      include: [
        {
          model: FinancialAccount,
          as: 'accounts',
          attributes: ['id', 'name', 'type', 'status', 'bank_balance', 'balance_synced_at']
        }
      ],
      order: [['created_at', 'DESC']]
    });

    return connections.map((conn) => {
      const json = conn.toJSON();
      const accounts = Array.isArray(json.accounts) ? json.accounts : [];
      return {
        ...json,
        accounts_count: accounts.length,
        active_accounts_count: accounts.filter((a) => a.status === 'active').length
      };
    });
  }

  async getConnectionById(userId, connectionIdentifier, context) {
    const connection = await this.findOwnedConnection(userId, connectionIdentifier, context);

    const [accounts, syncLogs] = await Promise.all([
      FinancialAccount.findAll({
        where: { bank_connection_id: connection.id, user_id: userId },
        order: [['created_at', 'DESC']]
      }),
      BankSyncLog.findAll({
        where: { bank_connection_id: connection.id, user_id: userId },
        order: [['started_at', 'DESC']],
        limit: 10
      })
    ]);

    return {
      ...connection.toJSON(),
      accounts: accounts.map((a) => a.toJSON()),
      recent_sync_logs: syncLogs.map((l) => l.toJSON())
    };
  }

  async syncManual(userId, connectionIdentifier, context) {
    const connection = await this.findOwnedConnection(userId, connectionIdentifier, context);
    return bankSyncService.syncConnectionAccounts(connection, {
      triggerType: 'manual',
      triggerProviderRefresh: true,
      bypassCooldown: false
    });
  }

  async disconnectConnection(userId, connectionIdentifier, context) {
    const connection = await this.findOwnedConnection(userId, connectionIdentifier, context);

    if (connection.status === 'disconnected') {
      throw new ServiceError('Esta conexão bancária já está desconectada.', 400, 'Already disconnected');
    }

    const provider = getBankingProvider(connection.provider);

    // Remove o item no provedor para interromper syncs automáticos e economizar limites do Open Finance
    try {
      await provider.deleteItem(connection.external_item_id);
    } catch (error) {
      // Se o item já não existe na Pluggy (404), prossegue com desconexão local
      if (error.statusCode !== 404) {
        throw error;
      }
    }

    await connection.update({
      status: 'disconnected',
      auto_sync_enabled: false,
      disconnected_at: new Date()
    });

    return connection.toJSON();
  }

  async listSyncLogs(userId, connectionIdentifier, context, { page = 1, limit = 20 } = {}) {
    const connection = await this.findOwnedConnection(userId, connectionIdentifier, context);

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (parsedPage - 1) * parsedLimit;

    const { count, rows } = await BankSyncLog.findAndCountAll({
      where: {
        bank_connection_id: connection.id,
        user_id: userId
      },
      order: [['started_at', 'DESC']],
      limit: parsedLimit,
      offset
    });

    return {
      logs: rows.map((l) => l.toJSON()),
      pagination: {
        total: count,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.max(1, Math.ceil(count / parsedLimit))
      }
    };
  }
}

module.exports = {
  bankConnectionService: new BankConnectionService(),
  buildClientUserId,
  parseClientUserId
};

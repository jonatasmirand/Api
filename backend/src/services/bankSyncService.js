const { BankSyncLog, FinancialAccount } = require('../models');
const { getBankingProvider } = require('../integrations/openFinance/BankingProviderFactory');
const openFinanceConfig = require('../config/openFinance');
const { ServiceError } = require('./financialAccountService');

class BankSyncService {
  /**
   * Sincroniza contas bancárias e saldos de uma BankConnection sem duplicação.
   */
  async syncConnectionAccounts(connection, options = {}) {
    const {
      triggerType = 'initial',
      triggerProviderRefresh = false,
      bypassCooldown = false
    } = options;

    if (connection.status === 'disconnected') {
      throw new ServiceError(
        'Esta conexão bancária foi desconectada. Crie uma nova conexão para sincronizar novamente.',
        400,
        'Connection disconnected'
      );
    }

    if (triggerType === 'manual' && !bypassCooldown && connection.last_manual_sync_at) {
      const cooldownMs = openFinanceConfig.sync.manualCooldownMinutes * 60 * 1000;
      const elapsedMs = Date.now() - new Date(connection.last_manual_sync_at).getTime();
      if (cooldownMs > 0 && elapsedMs < cooldownMs) {
        const remainingMinutes = Math.ceil((cooldownMs - elapsedMs) / 60000);
        throw new ServiceError(
          `Aguarde ${remainingMinutes} minuto(s) antes de solicitar uma nova sincronização manual para respeitar os limites do Open Finance.`,
          429,
          'Sync cooldown active'
        );
      }
    }

    const provider = getBankingProvider(connection.provider);

    const syncLog = await BankSyncLog.create({
      bank_connection_id: connection.id,
      user_id: connection.user_id,
      trigger_type: triggerType,
      status: 'running',
      started_at: new Date()
    });

    const previousStatus = connection.status;
    await connection.update({
      status: 'syncing',
      ...(triggerType === 'manual' ? { last_manual_sync_at: new Date() } : {})
    });

    try {
      let itemData = null;

      if (triggerProviderRefresh) {
        itemData = await provider.triggerItemSync(connection.external_item_id);
      } else {
        itemData = await provider.getItem(connection.external_item_id);
      }

      const institutionInfo = {
        institutionName: itemData?.institutionName || connection.institution_name,
        institutionPrimaryColor: itemData?.institutionPrimaryColor || '#2E9658'
      };

      const { accounts: externalAccounts, skippedUnsupported } = await provider.listAccounts(
        connection.external_item_id,
        institutionInfo
      );

      const now = new Date();
      let createdCount = 0;
      let updatedCount = 0;
      const syncedAccounts = [];

      for (const extAcc of externalAccounts) {
        const existing = await FinancialAccount.findOne({
          where: {
            provider: connection.provider,
            external_account_id: extAcc.externalAccountId
          }
        });

        if (existing) {
          // Proteção de integridade: nunca sobrescrever conta de outro usuário
          if (existing.user_id !== connection.user_id) {
            continue;
          }

          await existing.update({
            bank_connection_id: connection.id,
            institution: extAcc.institution || existing.institution,
            external_account_number: extAcc.externalAccountNumber || existing.external_account_number,
            currency_code: extAcc.currencyCode || existing.currency_code,
            bank_balance: extAcc.bankBalance,
            balance_synced_at: now,
            external_metadata: extAcc.externalMetadata
          });
          await existing.reload();
          updatedCount += 1;
          syncedAccounts.push(existing.toJSON());
        } else {
          const created = await FinancialAccount.create({
            user_id: connection.user_id,
            context: connection.context,
            origin: 'open_finance',
            provider: connection.provider,
            bank_connection_id: connection.id,
            external_account_id: extAcc.externalAccountId,
            external_account_number: extAcc.externalAccountNumber,
            name: extAcc.name,
            type: extAcc.type,
            institution: extAcc.institution,
            initial_balance: 0,
            bank_balance: extAcc.bankBalance,
            balance_synced_at: now,
            currency_code: extAcc.currencyCode || 'BRL',
            color: extAcc.color || '#2E9658',
            description: null,
            status: 'active',
            external_metadata: extAcc.externalMetadata
          });
          createdCount += 1;
          syncedAccounts.push(created.toJSON());
        }
      }

      const nextStatus =
        itemData?.status && itemData.status !== 'connecting' ? itemData.status : 'connected';

      await connection.update({
        institution_id: itemData?.institutionId || connection.institution_id,
        institution_name: itemData?.institutionName || connection.institution_name,
        institution_logo_url: itemData?.institutionLogoUrl || connection.institution_logo_url,
        status: nextStatus,
        provider_status: itemData?.providerStatus || connection.provider_status,
        execution_status: itemData?.executionStatus || connection.execution_status,
        consent_expires_at: itemData?.consentExpiresAt || connection.consent_expires_at,
        last_synced_at: now,
        last_error_code: itemData?.lastErrorCode || null,
        last_error_message: itemData?.lastErrorMessage || null
      });

      await syncLog.update({
        status: 'success',
        accounts_synced: syncedAccounts.length,
        finished_at: new Date()
      });

      return {
        connection: connection.toJSON(),
        accounts: syncedAccounts,
        stats: {
          accounts_synced: syncedAccounts.length,
          accounts_created: createdCount,
          accounts_updated: updatedCount,
          skipped_unsupported: skippedUnsupported
        },
        syncLog: syncLog.toJSON()
      };
    } catch (error) {
      const errorCode = error.code || error.errorType || 'SYNC_FAILED';
      const errorMessage = error.message || 'Falha ao sincronizar contas bancárias.';

      await connection.update({
        status: previousStatus === 'connecting' ? 'error_temporary' : previousStatus,
        last_error_code: String(errorCode).slice(0, 80),
        last_error_message: errorMessage
      });

      await syncLog.update({
        status: 'failed',
        error_code: String(errorCode).slice(0, 80),
        error_message: errorMessage,
        finished_at: new Date()
      });

      throw error;
    }
  }
}

module.exports = {
  bankSyncService: new BankSyncService()
};

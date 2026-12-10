const { maskAccountNumber } = require('../../../utils/crypto');

/**
 * Normaliza status + executionStatus do Item da Pluggy para o enum interno BankConnection.status.
 */
function mapPluggyItemStatus(providerStatus, executionStatus) {
  const exec = String(executionStatus || '').toUpperCase();
  const status = String(providerStatus || '').toUpperCase();

  if (exec === 'USER_AUTHORIZATION_REVOKED' || exec === 'USER_AUTHORIZATION_NOT_GRANTED') {
    return 'consent_revoked';
  }

  switch (status) {
    case 'UPDATED':
      return 'connected';
    case 'UPDATING':
      return 'syncing';
    case 'WAITING_USER_INPUT':
    case 'WAITING_USER_ACTION':
      return 'action_required';
    case 'LOGIN_ERROR':
      return 'reconnection_required';
    case 'OUTDATED':
      return 'error_temporary';
    default:
      return 'connecting';
  }
}

/**
 * Mapeia o Item bruto retornado por GET /items/{id} para o modelo neutro interno.
 */
function mapPluggyItem(rawItem) {
  if (!rawItem) return null;

  const connector = rawItem.connector || {};
  const errorObj = rawItem.error || null;

  return {
    externalItemId: String(rawItem.id),
    clientUserId: rawItem.clientUserId || null,
    institutionId: connector.id !== undefined && connector.id !== null ? String(connector.id) : null,
    institutionName: connector.name || 'Instituição Financeira',
    institutionLogoUrl: connector.imageUrl || null,
    institutionPrimaryColor: connector.primaryColor
      ? connector.primaryColor.startsWith('#')
        ? connector.primaryColor
        : `#${connector.primaryColor}`
      : null,
    status: mapPluggyItemStatus(rawItem.status, rawItem.executionStatus),
    providerStatus: rawItem.status || null,
    executionStatus: rawItem.executionStatus || null,
    consentExpiresAt: rawItem.consentExpiresAt ? new Date(rawItem.consentExpiresAt) : null,
    lastUpdatedAt: rawItem.lastUpdatedAt ? new Date(rawItem.lastUpdatedAt) : null,
    lastErrorCode: errorObj?.code || null,
    lastErrorMessage: errorObj?.message || null
  };
}

/**
 * Mapeia tipo/subtipo de conta da Pluggy para FinancialAccount.type.
 * Contas de cartão de crédito (type === 'CREDIT' ou subtype === 'CREDIT_CARD')
 * retornam null para serem ignoradas nesta etapa (fora do escopo de contas bancárias).
 */
function mapPluggyAccountType(rawAccount) {
  const type = String(rawAccount?.type || '').toUpperCase();
  const subtype = String(rawAccount?.subtype || '').toUpperCase();

  if (type === 'CREDIT' || subtype === 'CREDIT_CARD') {
    return null;
  }

  switch (subtype) {
    case 'CHECKING_ACCOUNT':
      return 'checking';
    case 'SAVINGS_ACCOUNT':
      return 'savings';
    case 'PAYMENT_ACCOUNT':
    case 'DIGITAL_WALLET':
      return 'digital_wallet';
    case 'INVESTMENT':
    case 'INVESTMENT_ACCOUNT':
      return 'investment';
    default:
      return type === 'BANK' ? 'checking' : 'other';
  }
}

/**
 * Converte conta bruta da Pluggy (GET /accounts) para DTO normalizado do FinGestão.
 */
function mapPluggyAccount(rawAccount, institutionInfo = {}) {
  const mappedType = mapPluggyAccountType(rawAccount);
  if (!mappedType) {
    return null;
  }

  const numericBalance =
    rawAccount.balance === null || rawAccount.balance === undefined
      ? 0
      : Math.round(Number(rawAccount.balance) * 100) / 100;

  const fallbackName =
    mappedType === 'savings'
      ? 'Conta Poupança'
      : mappedType === 'digital_wallet'
        ? 'Carteira Digital'
        : 'Conta Corrente';

  const accountName = String(rawAccount.name || rawAccount.marketingName || fallbackName)
    .trim()
    .slice(0, 100);

  return {
    externalAccountId: String(rawAccount.id),
    externalAccountNumber: maskAccountNumber(rawAccount.number),
    name: accountName.length >= 2 ? accountName : fallbackName,
    type: mappedType,
    institution: institutionInfo.institutionName
      ? String(institutionInfo.institutionName).slice(0, 100)
      : null,
    color: institutionInfo.institutionPrimaryColor || '#2E9658',
    currencyCode: String(rawAccount.currencyCode || 'BRL').slice(0, 3).toUpperCase(),
    bankBalance: Number.isFinite(numericBalance) ? numericBalance : 0,
    externalMetadata: {
      providerType: rawAccount.type || null,
      providerSubtype: rawAccount.subtype || null,
      marketingName: rawAccount.marketingName || null,
      owner: rawAccount.owner || null
    }
  };
}

module.exports = {
  mapPluggyItemStatus,
  mapPluggyItem,
  mapPluggyAccountType,
  mapPluggyAccount
};

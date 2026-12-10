/**
 * Contrato abstrato (Port) para provedores de Open Finance.
 * Todo módulo de domínio do FinGestão deve depender apenas desta interface,
 * nunca diretamente da API de um provedor específico (ex.: Pluggy).
 */
class BankingProvider {
  get providerName() {
    throw new Error('Método providerName não implementado.');
  }

  async createConnectToken(_params) {
    throw new Error('Método createConnectToken não implementado.');
  }

  async getItem(_externalItemId) {
    throw new Error('Método getItem não implementado.');
  }

  async triggerItemSync(_externalItemId) {
    throw new Error('Método triggerItemSync não implementado.');
  }

  async deleteItem(_externalItemId) {
    throw new Error('Método deleteItem não implementado.');
  }

  async listAccounts(_externalItemId) {
    throw new Error('Método listAccounts não implementado.');
  }

  async getAccountBalance(_externalAccountId) {
    throw new Error('Método getAccountBalance não implementado.');
  }
}

module.exports = BankingProvider;

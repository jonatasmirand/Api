const PluggyProvider = require('./pluggy/PluggyProvider');

const providers = new Map();

function getDefaultProviders() {
  if (!providers.has('pluggy')) {
    providers.set('pluggy', new PluggyProvider());
  }
  return providers;
}

function getBankingProvider(providerName = 'pluggy') {
  const registry = getDefaultProviders();
  const provider = registry.get(providerName);
  if (!provider) {
    throw new Error(`Provedor Open Finance não suportado: "${providerName}".`);
  }
  return provider;
}

/**
 * Permite registrar ou substituir um provedor (ex.: novos provedores ou mocks em testes).
 */
function registerBankingProvider(providerName, providerInstance) {
  providers.set(providerName, providerInstance);
}

function resetBankingProviders() {
  providers.clear();
}

module.exports = {
  getBankingProvider,
  registerBankingProvider,
  resetBankingProviders
};

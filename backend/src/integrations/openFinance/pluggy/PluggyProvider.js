const BankingProvider = require('../BankingProvider');
const { PluggyClient } = require('./PluggyClient');
const { mapPluggyItem, mapPluggyAccount } = require('./pluggyMappers');

class PluggyProvider extends BankingProvider {
  constructor(client = new PluggyClient()) {
    super();
    this.client = client;
  }

  get providerName() {
    return 'pluggy';
  }

  /**
   * POST https://api.pluggy.ai/connect_token
   * Retorna token temporário (30 min) seguro para abrir o Pluggy Connect no frontend.
   */
  async createConnectToken({ clientUserId, itemId, webhookUrl, avoidDuplicates = true } = {}) {
    const options = {
      avoidDuplicates: Boolean(avoidDuplicates)
    };

    if (clientUserId) {
      options.clientUserId = String(clientUserId);
    }

    if (webhookUrl) {
      options.webhookUrl = String(webhookUrl);
    }

    const body = { options };
    if (itemId) {
      body.itemId = String(itemId);
    }

    const response = await this.client.request('/connect_token', {
      method: 'POST',
      body: JSON.stringify(body)
    });

    return {
      connectToken: response.accessToken,
      expiresInSeconds: 30 * 60
    };
  }

  /**
   * GET https://api.pluggy.ai/items/{id}
   */
  async getItem(externalItemId) {
    const rawItem = await this.client.request(`/items/${encodeURIComponent(externalItemId)}`, {
      method: 'GET'
    });
    return mapPluggyItem(rawItem);
  }

  /**
   * PATCH https://api.pluggy.ai/items/{id}
   * Dispara nova sincronização do Item na Pluggy.
   */
  async triggerItemSync(externalItemId) {
    const rawItem = await this.client.request(`/items/${encodeURIComponent(externalItemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({})
    });
    return mapPluggyItem(rawItem);
  }

  /**
   * DELETE https://api.pluggy.ai/items/{id}
   */
  async deleteItem(externalItemId) {
    await this.client.request(`/items/${encodeURIComponent(externalItemId)}`, {
      method: 'DELETE'
    });
    return { deleted: true };
  }

  /**
   * GET https://api.pluggy.ai/accounts?itemId={id}
   */
  async listAccounts(externalItemId, institutionInfo = {}) {
    const response = await this.client.request(
      `/accounts?itemId=${encodeURIComponent(externalItemId)}`,
      { method: 'GET' }
    );

    const results = Array.isArray(response?.results) ? response.results : [];
    const mapped = [];
    let skippedUnsupported = 0;

    for (const rawAccount of results) {
      const account = mapPluggyAccount(rawAccount, institutionInfo);
      if (account) {
        mapped.push(account);
      } else {
        skippedUnsupported += 1;
      }
    }

    return {
      accounts: mapped,
      totalReturned: results.length,
      skippedUnsupported
    };
  }

  /**
   * GET https://api.pluggy.ai/accounts/{id}/balance
   */
  async getAccountBalance(externalAccountId) {
    const response = await this.client.request(
      `/accounts/${encodeURIComponent(externalAccountId)}/balance`,
      { method: 'GET' }
    );
    const balance =
      response?.balance === null || response?.balance === undefined
        ? 0
        : Math.round(Number(response.balance) * 100) / 100;
    return { balance };
  }
}

module.exports = PluggyProvider;

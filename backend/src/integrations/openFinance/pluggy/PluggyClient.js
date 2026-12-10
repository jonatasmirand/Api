const openFinanceConfig = require('../../../config/openFinance');

class PluggyApiError extends Error {
  constructor(message, statusCode = 502, code = 'PLUGGY_API_ERROR', details = null) {
    super(message);
    this.name = 'PluggyApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Cliente HTTP server-side para a API oficial da Pluggy (https://docs.pluggy.ai/).
 * Gerencia autenticação via POST /auth com cache em memória da apiKey (TTL 2h, renovação em 105min).
 */
class PluggyClient {
  constructor(config = openFinanceConfig.pluggy) {
    this.config = config;
    this.cachedApiKey = null;
    this.apiKeyExpiresAt = 0;
  }

  assertConfigured() {
    const clientId = process.env.PLUGGY_CLIENT_ID || this.config.clientId;
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET || this.config.clientSecret;

    if (!clientId || !clientSecret) {
      throw new PluggyApiError(
        'Integração Open Finance (Pluggy) não configurada. Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no backend/.env.',
        503,
        'PLUGGY_NOT_CONFIGURED'
      );
    }

    return {
      baseUrl: (process.env.PLUGGY_API_BASE_URL || this.config.baseUrl || 'https://api.pluggy.ai').replace(/\/+$/, ''),
      clientId,
      clientSecret
    };
  }

  async authenticate(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && this.cachedApiKey && now < this.apiKeyExpiresAt) {
      return this.cachedApiKey;
    }

    const { baseUrl, clientId, clientSecret } = this.assertConfigured();
    const response = await this._rawFetch(`${baseUrl}/auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({ clientId, clientSecret })
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data?.apiKey) {
      this.cachedApiKey = null;
      this.apiKeyExpiresAt = 0;
      throw new PluggyApiError(
        data?.message || 'Falha ao autenticar na API da Pluggy. Verifique PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.',
        response.status === 401 ? 502 : response.status || 502,
        data?.code || 'PLUGGY_AUTH_FAILED',
        data
      );
    }

    this.cachedApiKey = data.apiKey;
    this.apiKeyExpiresAt = now + (this.config.apiKeyTtlMs || 105 * 60 * 1000);
    return this.cachedApiKey;
  }

  async request(path, options = {}, retryOnUnauthorized = true) {
    const { baseUrl } = this.assertConfigured();
    const apiKey = await this.authenticate(false);

    const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = {
      Accept: 'application/json',
      'X-API-KEY': apiKey,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    };

    const response = await this._rawFetch(url, {
      ...options,
      headers
    });

    if (response.status === 401 && retryOnUnauthorized) {
      this.cachedApiKey = null;
      this.apiKeyExpiresAt = 0;
      return this.request(path, options, false);
    }

    if (response.status === 204) {
      return null;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new PluggyApiError(
        data?.message || `Erro na comunicação com a Pluggy (HTTP ${response.status}).`,
        response.status,
        data?.code || `PLUGGY_HTTP_${response.status}`,
        data
      );
    }

    return data;
  }

  async _rawFetch(url, options) {
    const controller = new AbortController();
    const timeoutMs = this.config.requestTimeoutMs || 20000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new PluggyApiError(
          'Tempo limite excedido ao comunicar com a API da Pluggy.',
          504,
          'PLUGGY_TIMEOUT'
        );
      }
      throw new PluggyApiError(
        `Falha de rede ao comunicar com a Pluggy: ${error.message}`,
        502,
        'PLUGGY_NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

module.exports = {
  PluggyClient,
  PluggyApiError
};

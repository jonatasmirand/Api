const openFinanceConfig = {
  pluggy: {
    baseUrl: (process.env.PLUGGY_API_BASE_URL || 'https://api.pluggy.ai').replace(/\/+$/, ''),
    clientId: process.env.PLUGGY_CLIENT_ID || '',
    clientSecret: process.env.PLUGGY_CLIENT_SECRET || '',
    webhookUrl: process.env.PLUGGY_WEBHOOK_URL || '',
    webhookSecret: process.env.PLUGGY_WEBHOOK_SECRET || '',
    // A apiKey da Pluggy expira em 2h (120 min); renovamos com margem em 105 min
    apiKeyTtlMs: 105 * 60 * 1000,
    requestTimeoutMs: parseInt(process.env.PLUGGY_TIMEOUT_MS, 10) || 20000
  },
  sync: {
    manualCooldownMinutes: Math.max(
      0,
      parseInt(process.env.OPEN_FINANCE_MANUAL_SYNC_COOLDOWN_MINUTES, 10) || 15
    )
  },
  encryptionKeyHex: process.env.OPEN_FINANCE_ENCRYPTION_KEY || ''
};

module.exports = openFinanceConfig;

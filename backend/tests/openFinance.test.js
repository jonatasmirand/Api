const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const { sequelize, User, BankConnection, BankSyncLog, FinancialAccount } = require('../src/models');
const {
  registerBankingProvider,
  resetBankingProviders
} = require('../src/integrations/openFinance/BankingProviderFactory');
const { buildClientUserId } = require('../src/services/bankConnectionService');

describe('API /api/v1/open-finance (Etapas 2 e 3)', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  let mockProvider;

  const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const extItemPersonalA = `pluggy-item-personal-${uniqueSuffix}`;
  const extItemBusinessA = `pluggy-item-business-${uniqueSuffix}`;
  const extItemUserB = `pluggy-item-userb-${uniqueSuffix}`;
  const extAccCheckingA = `pluggy-acc-checking-${uniqueSuffix}`;
  const extAccSavingsA = `pluggy-acc-savings-${uniqueSuffix}`;
  const extAccBizA = `pluggy-acc-biz-${uniqueSuffix}`;

  let currentCheckingBalance = 2450.75;

  beforeAll(async () => {
    await sequelize.authenticate();

    userA = await User.create({
      name: 'OpenFinance User A',
      email: `test.of.a.${uniqueSuffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'OpenFinance User B',
      email: `test.of.b.${uniqueSuffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    tokenA = jwt.sign(
      { userId: userA.id, email: userA.email, role: userA.role, planId: userA.plan_id },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    tokenB = jwt.sign(
      { userId: userB.id, email: userB.email, role: userB.role, planId: userB.plan_id },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    mockProvider = {
      providerName: 'pluggy',
      createConnectToken: jest.fn(async ({ clientUserId, itemId }) => ({
        connectToken: `mock-connect-token-${clientUserId}-${itemId || 'new'}`,
        expiresInSeconds: 1800
      })),
      getItem: jest.fn(async (externalItemId) => {
        if (externalItemId === extItemPersonalA) {
          return {
            externalItemId,
            clientUserId: buildClientUserId(userA.id, 'personal'),
            institutionId: '201',
            institutionName: 'Nubank',
            institutionLogoUrl: 'https://cdn.pluggy.ai/assets/connector-icons/201.svg',
            institutionPrimaryColor: '#820AD1',
            status: 'connected',
            providerStatus: 'UPDATED',
            executionStatus: 'SUCCESS',
            consentExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
            lastUpdatedAt: new Date(),
            lastErrorCode: null,
            lastErrorMessage: null
          };
        }
        if (externalItemId === extItemBusinessA) {
          return {
            externalItemId,
            clientUserId: buildClientUserId(userA.id, 'business'),
            institutionId: '202',
            institutionName: 'Banco Inter PJ',
            institutionLogoUrl: 'https://cdn.pluggy.ai/assets/connector-icons/202.svg',
            institutionPrimaryColor: '#FF7A00',
            status: 'connected',
            providerStatus: 'UPDATED',
            executionStatus: 'SUCCESS',
            consentExpiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
            lastUpdatedAt: new Date(),
            lastErrorCode: null,
            lastErrorMessage: null
          };
        }
        if (externalItemId === extItemUserB) {
          return {
            externalItemId,
            clientUserId: buildClientUserId(userB.id, 'personal'),
            institutionId: '203',
            institutionName: 'Itaú',
            institutionLogoUrl: null,
            institutionPrimaryColor: '#EC7000',
            status: 'connected',
            providerStatus: 'UPDATED',
            executionStatus: 'SUCCESS',
            consentExpiresAt: null,
            lastUpdatedAt: new Date(),
            lastErrorCode: null,
            lastErrorMessage: null
          };
        }
        return null;
      }),
      triggerItemSync: jest.fn(async (externalItemId) => mockProvider.getItem(externalItemId)),
      deleteItem: jest.fn(async () => ({ deleted: true })),
      listAccounts: jest.fn(async (externalItemId) => {
        if (externalItemId === extItemPersonalA) {
          return {
            accounts: [
              {
                externalAccountId: extAccCheckingA,
                externalAccountNumber: '****4321',
                name: 'NuConta Corrente',
                type: 'checking',
                institution: 'Nubank',
                color: '#820AD1',
                currencyCode: 'BRL',
                bankBalance: currentCheckingBalance,
                externalMetadata: { providerType: 'BANK', providerSubtype: 'CHECKING_ACCOUNT' }
              },
              {
                externalAccountId: extAccSavingsA,
                externalAccountNumber: '****9876',
                name: 'Caixinha Poupança',
                type: 'savings',
                institution: 'Nubank',
                color: '#820AD1',
                currencyCode: 'BRL',
                bankBalance: 500,
                externalMetadata: { providerType: 'BANK', providerSubtype: 'SAVINGS_ACCOUNT' }
              }
            ],
            totalReturned: 3,
            skippedUnsupported: 1
          };
        }
        if (externalItemId === extItemBusinessA) {
          return {
            accounts: [
              {
                externalAccountId: extAccBizA,
                externalAccountNumber: '****1111',
                name: 'Conta Corrente PJ',
                type: 'checking',
                institution: 'Banco Inter PJ',
                color: '#FF7A00',
                currencyCode: 'BRL',
                bankBalance: 12000,
                externalMetadata: { providerType: 'BANK', providerSubtype: 'CHECKING_ACCOUNT' }
              }
            ],
            totalReturned: 1,
            skippedUnsupported: 0
          };
        }
        return { accounts: [], totalReturned: 0, skippedUnsupported: 0 };
      })
    };

    registerBankingProvider('pluggy', mockProvider);
  });

  afterAll(async () => {
    resetBankingProviders();
    if (userA) {
      await BankSyncLog.destroy({ where: { user_id: userA.id } });
      await FinancialAccount.destroy({ where: { user_id: userA.id } });
      await BankConnection.destroy({ where: { user_id: userA.id } });
      await User.destroy({ where: { id: userA.id } });
    }
    if (userB) {
      await BankSyncLog.destroy({ where: { user_id: userB.id } });
      await FinancialAccount.destroy({ where: { user_id: userB.id } });
      await BankConnection.destroy({ where: { user_id: userB.id } });
      await User.destroy({ where: { id: userB.id } });
    }
    await sequelize.close();
  });

  it('deve bloquear rotas Open Finance sem autenticação JWT', async () => {
    const res1 = await request(app)
      .post('/api/v1/open-finance/connect-token')
      .send({ context: 'personal' });
    expect(res1.status).toBe(401);

    const res2 = await request(app).get('/api/v1/open-finance/connections');
    expect(res2.status).toBe(401);
  });

  it('deve gerar Connect Token vinculado ao usuário e contexto ativo', async () => {
    const res = await request(app)
      .post('/api/v1/open-finance/connect-token')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ context: 'personal' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.connectToken).toContain(`fingestao:${userA.id}:personal`);
    expect(res.body.data.provider).toBe('pluggy');
    expect(mockProvider.createConnectToken).toHaveBeenCalledWith(
      expect.objectContaining({
        clientUserId: `fingestao:${userA.id}:personal`,
        avoidDuplicates: true
      })
    );
  });

  let personalConnectionId;
  let importedCheckingAccountId;

  it('deve registrar conexão bancária e importar contas e saldos sem duplicidade', async () => {
    const res = await request(app)
      .post('/api/v1/open-finance/connections')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ externalItemId: extItemPersonalA, context: 'personal' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.connection.institution_name).toBe('Nubank');
    expect(res.body.data.connection.status).toBe('connected');
    expect(res.body.data.accounts.length).toBe(2);
    expect(res.body.data.stats).toMatchObject({
      accounts_synced: 2,
      accounts_created: 2,
      accounts_updated: 0,
      skipped_unsupported: 1
    });

    personalConnectionId = res.body.data.connection.id;
    const checking = res.body.data.accounts.find((a) => a.external_account_id === extAccCheckingA);
    expect(checking).toMatchObject({
      origin: 'open_finance',
      provider: 'pluggy',
      context: 'personal',
      bank_balance: 2450.75,
      initial_balance: 0,
      external_account_number: '****4321'
    });
    importedCheckingAccountId = checking.id;

    // Re-registrar / ressincronizar o mesmo item não deve duplicar contas e deve atualizar saldo
    currentCheckingBalance = 3100.25;
    const resAgain = await request(app)
      .post('/api/v1/open-finance/connections')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ externalItemId: extItemPersonalA, context: 'personal' });

    expect(resAgain.status).toBe(201);
    expect(resAgain.body.data.stats).toMatchObject({
      accounts_synced: 2,
      accounts_created: 0,
      accounts_updated: 2
    });
    const updatedChecking = resAgain.body.data.accounts.find(
      (a) => a.external_account_id === extAccCheckingA
    );
    expect(updatedChecking.bank_balance).toBe(3100.25);
  });

  it('deve impedir vinculação de itemId pertencente a outro usuário (anti-IDOR)', async () => {
    const res = await request(app)
      .post('/api/v1/open-finance/connections')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ externalItemId: extItemUserB, context: 'personal' });

    expect(res.status).toBe(403);
  });

  it('deve manter separação estrita entre contextos pessoal e empresarial e coexistir com conta manual', async () => {
    // Cadastra conta manual pessoal
    const manualRes = await request(app)
      .post('/api/v1/financial-accounts')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Carteira Física',
        type: 'cash',
        context: 'personal',
        initial_balance: 150
      });
    expect(manualRes.status).toBe(201);

    // Conecta banco empresarial
    const bizConnRes = await request(app)
      .post('/api/v1/open-finance/connections')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ externalItemId: extItemBusinessA, context: 'business' });
    expect(bizConnRes.status).toBe(201);

    // Listagem pessoal: 2 conectadas (3100.25 + 500) + 1 manual (150) = 3750.25
    const personalAccountsRes = await request(app)
      .get('/api/v1/financial-accounts?context=personal')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(personalAccountsRes.status).toBe(200);
    expect(personalAccountsRes.body.data.length).toBe(3);
    expect(personalAccountsRes.body.summary).toMatchObject({
      total_balance: 3750.25,
      total_initial_balance: 150,
      active_count: 3,
      manual_count: 1,
      connected_count: 2
    });

    // Filtro por origem=open_finance no contexto pessoal
    const onlyConnectedRes = await request(app)
      .get('/api/v1/financial-accounts?context=personal&origin=open_finance')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(onlyConnectedRes.status).toBe(200);
    expect(onlyConnectedRes.body.data.length).toBe(2);

    // Listagem empresarial: 1 conectada (12000) — zero mistura com pessoal
    const bizAccountsRes = await request(app)
      .get('/api/v1/financial-accounts?context=business')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(bizAccountsRes.status).toBe(200);
    expect(bizAccountsRes.body.data.length).toBe(1);
    expect(bizAccountsRes.body.summary.total_balance).toBe(12000);

    // Conexões empresariais não devem listar conexão pessoal
    const bizConnsList = await request(app)
      .get('/api/v1/open-finance/connections?context=business')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(bizConnsList.status).toBe(200);
    expect(bizConnsList.body.data.length).toBe(1);
    expect(bizConnsList.body.data[0].institution_name).toBe('Banco Inter PJ');
  });

  it('deve impedir edição manual do saldo em conta Open Finance mas permitir editar apelido e cor', async () => {
    const blockedRes = await request(app)
      .put(`/api/v1/financial-accounts/${importedCheckingAccountId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ initial_balance: 9999 });
    expect(blockedRes.status).toBe(400);

    const allowedRes = await request(app)
      .put(`/api/v1/financial-accounts/${importedCheckingAccountId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'NuConta Principal', color: '#1F6B43' });
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.body.data.account.name).toBe('NuConta Principal');
    expect(allowedRes.body.data.account.bank_balance).toBe(3100.25);
  });

  it('deve sincronizar manualmente, aplicar cooldown e registrar sync logs', async () => {
    currentCheckingBalance = 3400.0;
    const syncRes = await request(app)
      .post(`/api/v1/open-finance/connections/${personalConnectionId}/sync?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(syncRes.status).toBe(200);
    expect(mockProvider.triggerItemSync).toHaveBeenCalledWith(extItemPersonalA);

    // Segunda sincronização imediata deve respeitar cooldown (429)
    const cooldownRes = await request(app)
      .post(`/api/v1/open-finance/connections/${personalConnectionId}/sync?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(cooldownRes.status).toBe(429);

    // Histórico de logs registrado
    const logsRes = await request(app)
      .get(`/api/v1/open-finance/connections/${personalConnectionId}/sync-logs?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('deve impedir outro usuário de sincronizar ou desconectar conexão de userA e permitir desconexão preservando histórico', async () => {
    const idorRes = await request(app)
      .delete(`/api/v1/open-finance/connections/${personalConnectionId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(idorRes.status).toBe(404);

    const disconnectRes = await request(app)
      .delete(`/api/v1/open-finance/connections/${personalConnectionId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(disconnectRes.status).toBe(200);
    expect(disconnectRes.body.data.connection.status).toBe('disconnected');
    expect(mockProvider.deleteItem).toHaveBeenCalledWith(extItemPersonalA);

    // Conta importada permanece preservada após desconexão
    const accountAfter = await FinancialAccount.findByPk(importedCheckingAccountId);
    expect(accountAfter).not.toBeNull();
    expect(accountAfter.bank_balance).toBe(3400);
  });
});

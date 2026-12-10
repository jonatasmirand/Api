const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const {
  sequelize,
  User,
  FinancialAccount,
  Category,
  FinancialMovement
} = require('../src/models');

describe('API /api/v1/dashboard/summary', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  beforeAll(async () => {
    await sequelize.authenticate();

    userA = await User.create({
      name: 'Dashboard User A',
      email: `test.dash.a.${suffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'Dashboard User B',
      email: `test.dash.b.${suffix}@fingestao.test`,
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

    const accPersonalManual = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Conta Corrente Pessoal',
      type: 'checking',
      origin: 'manual',
      initial_balance: 1000,
      status: 'active'
    });

    const accPersonalOpenFinance = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Banco Conectado',
      type: 'checking',
      origin: 'open_finance',
      initial_balance: 0,
      bank_balance: 2500.5,
      status: 'active'
    });

    const accBusiness = await FinancialAccount.create({
      user_id: userA.id,
      context: 'business',
      name: 'Conta Empresa',
      type: 'checking',
      origin: 'manual',
      initial_balance: 10000,
      status: 'active'
    });

    const accUserB = await FinancialAccount.create({
      user_id: userB.id,
      context: 'personal',
      name: 'Conta Outro Usuário',
      type: 'checking',
      origin: 'manual',
      initial_balance: 99999,
      status: 'active'
    });

    const catMoradia = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Moradia',
      type: 'expense',
      color: '#2E9658',
      status: 'active'
    });

    const catSalario = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Salário',
      type: 'income',
      color: '#16A34A',
      status: 'active'
    });

    // Movimentações pessoais do usuário A em 2026-08 (mês alvo do teste) e 2026-07 (mês anterior)
    await FinancialMovement.bulkCreate([
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalManual.id,
        category_id: catSalario.id,
        type: 'income',
        description: 'Salário Agosto',
        amount: 5000,
        movement_date: '2026-08-05',
        paid_at: '2026-08-05',
        status: 'paid'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalManual.id,
        category_id: catSalario.id,
        type: 'income',
        description: 'Freelance Agosto',
        amount: 1200,
        movement_date: '2026-08-25',
        status: 'pending'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalManual.id,
        category_id: catMoradia.id,
        type: 'expense',
        description: 'Aluguel Agosto',
        amount: 1500,
        movement_date: '2026-08-10',
        paid_at: '2026-08-10',
        status: 'paid'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalOpenFinance.id,
        category_id: null,
        type: 'expense',
        description: 'Internet Agosto',
        amount: 500,
        movement_date: '2026-08-20',
        status: 'pending'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalManual.id,
        category_id: catSalario.id,
        type: 'income',
        description: 'Salário Julho',
        amount: 4000,
        movement_date: '2026-07-05',
        paid_at: '2026-07-05',
        status: 'paid'
      },
      // Conta vencida antiga (em atraso em relação a hoje)
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalManual.id,
        category_id: catMoradia.id,
        type: 'expense',
        description: 'Condomínio em atraso',
        counterparty: 'Condomínio Central',
        amount: 350,
        movement_date: '2020-01-10',
        status: 'pending'
      },
      // Movimentação empresarial do usuário A (não deve vazar para o contexto pessoal)
      {
        user_id: userA.id,
        context: 'business',
        financial_account_id: accBusiness.id,
        category_id: null,
        type: 'income',
        description: 'Faturamento Empresa',
        amount: 25000,
        movement_date: '2026-08-12',
        paid_at: '2026-08-12',
        status: 'paid'
      },
      // Movimentação do usuário B (não deve vazar para o usuário A)
      {
        user_id: userB.id,
        context: 'personal',
        financial_account_id: accUserB.id,
        category_id: null,
        type: 'income',
        description: 'Receita Usuário B',
        amount: 88888,
        movement_date: '2026-08-15',
        paid_at: '2026-08-15',
        status: 'paid'
      }
    ]);
  });

  afterAll(async () => {
    if (userA) {
      await FinancialMovement.destroy({ where: { user_id: userA.id } });
      await Category.destroy({ where: { user_id: userA.id } });
      await FinancialAccount.destroy({ where: { user_id: userA.id } });
      await User.destroy({ where: { id: userA.id } });
    }
    if (userB) {
      await FinancialMovement.destroy({ where: { user_id: userB.id } });
      await Category.destroy({ where: { user_id: userB.id } });
      await FinancialAccount.destroy({ where: { user_id: userB.id } });
      await User.destroy({ where: { id: userB.id } });
    }
    await sequelize.close();
  });

  test('exige autenticação JWT', async () => {
    const res = await request(app).get('/api/v1/dashboard/summary');
    expect(res.status).toBe(401);
  });

  test('rejeita parâmetros inválidos de contexto ou mês', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/summary?context=invalid&month=15')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
  });

  test('retorna KPIs, saldos reais, série de 6 meses, categorias e pendências isolados no contexto pessoal', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/summary?context=personal&year=2026&month=8')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const { data } = res.body;

    expect(data.context).toBe('personal');
    expect(data.period.year).toBe(2026);
    expect(data.period.month).toBe(8);

    // Conta manual: 1000 + (5000 + 4000) - 1500 = 8500
    // Conta open finance: bank_balance = 2500.50
    // Total = 11000.50
    expect(data.kpis.total_balance).toBe(11000.5);
    expect(data.kpis.active_accounts_count).toBe(2);
    expect(data.kpis.manual_accounts_count).toBe(1);
    expect(data.kpis.connected_accounts_count).toBe(1);

    // Agosto 2026
    expect(data.kpis.month_income_paid).toBe(5000);
    expect(data.kpis.month_income_pending).toBe(1200);
    expect(data.kpis.month_income_total).toBe(6200);
    expect(data.kpis.month_expense_paid).toBe(1500);
    expect(data.kpis.month_expense_pending).toBe(500);
    expect(data.kpis.month_expense_total).toBe(2000);
    expect(data.kpis.month_net).toBe(4200);
    expect(data.kpis.month_paid_net).toBe(3500);

    // Julho 2026 (mês anterior)
    expect(data.kpis.prev_month_income_total).toBe(4000);
    expect(data.kpis.prev_month_expense_total).toBe(0);
    expect(data.kpis.prev_month_net).toBe(4000);

    // Vencidos (inclui pelo menos 2020-01-10 e quaisquer pendentes anteriores a hoje)
    expect(data.kpis.overdue_payable_count).toBeGreaterThanOrEqual(1);
    expect(data.kpis.overdue_payable_total).toBeGreaterThanOrEqual(350);

    // Série de 6 meses: Mar/2026 a Ago/2026
    expect(data.monthly_series).toHaveLength(6);
    expect(data.monthly_series[4]).toMatchObject({ ym: '2026-07', income: 4000, expense: 0 });
    expect(data.monthly_series[5]).toMatchObject({ ym: '2026-08', income: 6200, expense: 2000, net: 4200 });

    // Despesas por categoria em Agosto: Moradia (1500 = 75%) e Sem categoria (500 = 25%)
    expect(data.expenses_by_category).toHaveLength(2);
    expect(data.expenses_by_category[0]).toMatchObject({
      name: 'Moradia',
      total: 1500,
      percentage: 75
    });
    expect(data.expenses_by_category[1]).toMatchObject({
      category_id: null,
      name: 'Sem categoria',
      total: 500,
      percentage: 25
    });

    // Próximos vencimentos ordenados por movement_date ASC (primeiro deve ser 2020-01-10)
    expect(data.upcoming_bills.length).toBeGreaterThanOrEqual(1);
    expect(data.upcoming_bills[0].description).toBe('Condomínio em atraso');

    // Últimas movimentações não devem conter dados de business nem de userB
    const descriptions = data.recent_movements.map((m) => m.description);
    expect(descriptions).not.toContain('Faturamento Empresa');
    expect(descriptions).not.toContain('Receita Usuário B');
  });

  test('mantém contexto empresarial totalmente isolado do pessoal', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/summary?context=business&year=2026&month=8')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const { data } = res.body;

    expect(data.context).toBe('business');
    // Conta Empresa: 10000 + 25000 = 35000
    expect(data.kpis.total_balance).toBe(35000);
    expect(data.kpis.active_accounts_count).toBe(1);
    expect(data.kpis.month_income_total).toBe(25000);
    expect(data.kpis.month_expense_total).toBe(0);
    expect(data.upcoming_bills).toHaveLength(0);
  });

  test('mantém isolamento estrito entre usuários', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/summary?context=personal&year=2026&month=8')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    const { data } = res.body;

    // User B: 99999 + 88888 = 188887
    expect(data.kpis.total_balance).toBe(188887);
    expect(data.kpis.month_income_total).toBe(88888);
    expect(data.accounts).toHaveLength(1);
  });
});

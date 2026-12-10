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

describe('API /api/v1/reports', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  let acc1A;
  let acc2A;
  let accBizA;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  beforeAll(async () => {
    await sequelize.authenticate();

    userA = await User.create({
      name: 'Reports User A',
      email: `test.rep.a.${suffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'Reports User B',
      email: `test.rep.b.${suffix}@fingestao.test`,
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

    acc1A = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Conta Principal',
      type: 'checking',
      initial_balance: 1000,
      status: 'active'
    });

    acc2A = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Carteira',
      type: 'cash',
      initial_balance: 200,
      status: 'active'
    });

    accBizA = await FinancialAccount.create({
      user_id: userA.id,
      context: 'business',
      name: 'Conta PJ',
      type: 'checking',
      initial_balance: 5000,
      status: 'active'
    });

    const accUserB = await FinancialAccount.create({
      user_id: userB.id,
      context: 'personal',
      name: 'Conta B',
      type: 'checking',
      initial_balance: 500,
      status: 'active'
    });

    const catSal = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Salário',
      type: 'income',
      color: '#16A34A',
      status: 'active'
    });

    const catCasa = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Moradia',
      type: 'expense',
      color: '#DC2626',
      status: 'active'
    });

    await FinancialMovement.bulkCreate([
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: acc1A.id,
        category_id: catSal.id,
        type: 'income',
        description: 'Salário Jan',
        amount: 6000,
        movement_date: '2026-01-05',
        paid_at: '2026-01-05',
        status: 'paid'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: acc1A.id,
        category_id: catCasa.id,
        type: 'expense',
        description: 'Aluguel Jan',
        counterparty: 'Imobiliária',
        amount: 2000,
        movement_date: '2026-01-10',
        paid_at: '2026-01-10',
        status: 'paid'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: acc2A.id,
        category_id: null,
        type: 'expense',
        description: 'Despesa Pendente Fev',
        amount: 1000,
        movement_date: '2026-02-15',
        status: 'pending'
      },
      {
        user_id: userA.id,
        context: 'business',
        financial_account_id: accBizA.id,
        category_id: null,
        type: 'income',
        description: 'Receita Empresarial',
        amount: 15000,
        movement_date: '2026-01-20',
        paid_at: '2026-01-20',
        status: 'paid'
      },
      {
        user_id: userB.id,
        context: 'personal',
        financial_account_id: accUserB.id,
        category_id: null,
        type: 'income',
        description: 'Receita User B',
        amount: 9999,
        movement_date: '2026-01-12',
        paid_at: '2026-01-12',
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
      await FinancialAccount.destroy({ where: { user_id: userB.id } });
      await User.destroy({ where: { id: userB.id } });
    }
    await sequelize.close();
  });

  test('exige autenticação JWT', async () => {
    const res = await request(app).get('/api/v1/reports/overview');
    expect(res.status).toBe(401);
  });

  test('rejeita intervalo de datas invertido', async () => {
    const res = await request(app)
      .get('/api/v1/reports/overview?context=personal&dateFrom=2026-03-01&dateTo=2026-01-01')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
  });

  test('retorna overview consolidado com fluxo mensal, categorias, contas e top despesas', async () => {
    const res = await request(app)
      .get('/api/v1/reports/overview?context=personal&dateFrom=2026-01-01&dateTo=2026-02-28')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const { data } = res.body;

    expect(data.kpis.total_income).toBe(6000);
    expect(data.kpis.total_expense).toBe(3000);
    expect(data.kpis.paid_expense).toBe(2000);
    expect(data.kpis.pending_expense).toBe(1000);
    expect(data.kpis.net_result).toBe(3000);
    expect(data.kpis.savings_rate).toBe(50);

    // Série mensal de Jan e Fev com saldo acumulado
    expect(data.cashflow_monthly).toHaveLength(2);
    expect(data.cashflow_monthly[0]).toMatchObject({
      ym: '2026-01',
      income: 6000,
      expense: 2000,
      net: 4000,
      cumulative_net: 4000
    });
    expect(data.cashflow_monthly[1]).toMatchObject({
      ym: '2026-02',
      income: 0,
      expense: 1000,
      net: -1000,
      cumulative_net: 3000
    });

    // Categorias de despesa: Moradia (2000) e Sem categoria (1000)
    expect(data.by_category.expenses).toHaveLength(2);
    expect(data.by_category.expenses[0]).toMatchObject({ name: 'Moradia', total: 2000 });

    // Top despesas ordenado por valor decrescente
    expect(data.top_expenses).toHaveLength(2);
    expect(data.top_expenses[0].description).toBe('Aluguel Jan');

    // Filtro por status=paid exclui a despesa pendente de Fev
    const paidOnly = await request(app)
      .get('/api/v1/reports/overview?context=personal&dateFrom=2026-01-01&dateTo=2026-02-28&status=paid')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(paidOnly.status).toBe(200);
    expect(paidOnly.body.data.kpis.total_expense).toBe(2000);
  });

  test('exporta CSV com dados isolados do contexto e usuário', async () => {
    const res = await request(app)
      .get('/api/v1/reports/export/csv?context=personal&dateFrom=2026-01-01&dateTo=2026-02-28')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('relatorio-fingestao-personal-2026-01-01-a-2026-02-28.csv');
    expect(res.text).toContain('Salário Jan');
    expect(res.text).toContain('Aluguel Jan');
    expect(res.text).not.toContain('Receita Empresarial');
    expect(res.text).not.toContain('Receita User B');

    // Usuário B exporta apenas seus próprios dados
    const resB = await request(app)
      .get('/api/v1/reports/export/csv?context=personal&dateFrom=2026-01-01&dateTo=2026-02-28')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(resB.status).toBe(200);
    expect(resB.text).toContain('Receita User B');
    expect(resB.text).not.toContain('Salário Jan');
  });
});

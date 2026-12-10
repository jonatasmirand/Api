const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const {
  sequelize,
  User,
  FinancialAccount,
  Category,
  FinancialMovement,
  Budget,
  FinancialGoal
} = require('../src/models');

describe('API /api/v1/planning', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  let accPersonalA;
  let catExpenseA;
  let catExpense2A;
  let catIncomeA;
  let catBusinessA;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  beforeAll(async () => {
    await sequelize.authenticate();

    userA = await User.create({
      name: 'Planning User A',
      email: `test.plan.a.${suffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'Planning User B',
      email: `test.plan.b.${suffix}@fingestao.test`,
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

    accPersonalA = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Conta Planejamento A',
      type: 'checking',
      initial_balance: 2000,
      status: 'active'
    });

    catExpenseA = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Alimentação',
      type: 'expense',
      color: '#EA580C',
      status: 'active'
    });

    catExpense2A = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Lazer',
      type: 'expense',
      color: '#7C3AED',
      status: 'active'
    });

    catIncomeA = await Category.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Salário',
      type: 'income',
      color: '#16A34A',
      status: 'active'
    });

    catBusinessA = await Category.create({
      user_id: userA.id,
      context: 'business',
      name: 'Fornecedores',
      type: 'expense',
      color: '#2563EB',
      status: 'active'
    });

    // Despesas reais em Setembro/2026
    await FinancialMovement.bulkCreate([
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpenseA.id,
        type: 'expense',
        description: 'Supermercado',
        amount: 650,
        movement_date: '2026-09-05',
        paid_at: '2026-09-05',
        status: 'paid'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpenseA.id,
        type: 'expense',
        description: 'Restaurante',
        amount: 250,
        movement_date: '2026-09-12',
        status: 'pending'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpense2A.id,
        type: 'expense',
        description: 'Cinema',
        amount: 120,
        movement_date: '2026-09-18',
        paid_at: '2026-09-18',
        status: 'paid'
      }
    ]);
  });

  afterAll(async () => {
    if (userA) {
      await Budget.destroy({ where: { user_id: userA.id } });
      await FinancialGoal.destroy({ where: { user_id: userA.id } });
      await FinancialMovement.destroy({ where: { user_id: userA.id } });
      await Category.destroy({ where: { user_id: userA.id } });
      await FinancialAccount.destroy({ where: { user_id: userA.id } });
      await User.destroy({ where: { id: userA.id } });
    }
    if (userB) {
      await Budget.destroy({ where: { user_id: userB.id } });
      await FinancialGoal.destroy({ where: { user_id: userB.id } });
      await User.destroy({ where: { id: userB.id } });
    }
    await sequelize.close();
  });

  test('exige autenticação JWT', async () => {
    const res = await request(app).get('/api/v1/planning/overview');
    expect(res.status).toBe(401);
  });

  test('impede criar orçamento para categoria de receita ou de outro contexto', async () => {
    const resIncome = await request(app)
      .post('/api/v1/planning/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        category_id: catIncomeA.id,
        year: 2026,
        month: 9,
        planned_amount: 1000
      });
    expect(resIncome.status).toBe(400);

    const resWrongContext = await request(app)
      .post('/api/v1/planning/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        category_id: catBusinessA.id,
        year: 2026,
        month: 9,
        planned_amount: 1000
      });
    expect(resWrongContext.status).toBe(404);
  });

  test('cria orçamento, compara com despesas reais, detecta categoria sem teto e impede duplicidade', async () => {
    const createRes = await request(app)
      .post('/api/v1/planning/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        category_id: catExpenseA.id,
        year: 2026,
        month: 9,
        planned_amount: 1000,
        notes: 'Teto mensal de alimentação'
      });

    expect(createRes.status).toBe(201);
    const budgetId = createRes.body.data.id;

    // Duplicidade no mesmo mês deve retornar 409
    const dupRes = await request(app)
      .post('/api/v1/planning/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        category_id: catExpenseA.id,
        year: 2026,
        month: 9,
        planned_amount: 1200
      });
    expect(dupRes.status).toBe(409);

    // Overview deve mostrar Alimentação com 900 gastos (650 pago + 250 pendente = 90%, warning) e Lazer como sem orçamento (120)
    const overviewRes = await request(app)
      .get('/api/v1/planning/overview?context=personal&year=2026&month=9')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(overviewRes.status).toBe(200);
    const { data } = overviewRes.body;

    expect(data.summary.total_planned).toBe(1000);
    expect(data.summary.total_spent_budgeted).toBe(900);
    expect(data.summary.total_unbudgeted_expenses).toBe(120);
    expect(data.summary.total_spent_all_expenses).toBe(1020);
    expect(data.summary.remaining_budget).toBe(100);
    expect(data.summary.usage_percent).toBe(90);
    expect(data.summary.warning_count).toBe(1);
    expect(data.summary.exceeded_count).toBe(0);

    expect(data.budgets).toHaveLength(1);
    expect(data.budgets[0]).toMatchObject({
      id: budgetId,
      spent_paid: 650,
      spent_pending: 250,
      spent_total: 900,
      alert_status: 'warning'
    });

    expect(data.unbudgeted_categories).toHaveLength(1);
    expect(data.unbudgeted_categories[0]).toMatchObject({
      category_id: catExpense2A.id,
      name: 'Lazer',
      spent_total: 120
    });

    // Copia orçamento de Setembro/2026 para Outubro/2026
    const copyRes = await request(app)
      .post('/api/v1/planning/budgets/copy-previous')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        year: 2026,
        month: 10
      });
    expect(copyRes.status).toBe(201);
    expect(copyRes.body.data.copied_count).toBe(1);

    // Edita orçamento de Setembro para 800 (agora 900 > 800 => exceeded)
    const editRes = await request(app)
      .put(`/api/v1/planning/budgets/${budgetId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ planned_amount: 800 });
    expect(editRes.status).toBe(200);

    const overviewAfterEdit = await request(app)
      .get('/api/v1/planning/overview?context=personal&year=2026&month=9')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(overviewAfterEdit.body.data.budgets[0].alert_status).toBe('exceeded');
    expect(overviewAfterEdit.body.data.summary.exceeded_count).toBe(1);

    // Usuário B não pode editar nem excluir orçamento do Usuário A (anti-IDOR)
    const idorRes = await request(app)
      .delete(`/api/v1/planning/budgets/${budgetId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(idorRes.status).toBe(404);
  });

  test('cria meta financeira, registra aporte/resgate, conclui automaticamente e mantém isolamento', async () => {
    const createRes = await request(app)
      .post('/api/v1/planning/goals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        context: 'personal',
        name: 'Reserva de Emergência',
        description: '6 meses de despesas fixas',
        target_amount: 10000,
        current_amount: 4000,
        target_date: '2027-12-31',
        color: '#2E9658'
      });

    expect(createRes.status).toBe(201);
    const goalId = createRes.body.data.id;
    expect(createRes.body.data.progress_percent).toBe(40);
    expect(createRes.body.data.status).toBe('active');
    expect(createRes.body.data.suggested_monthly_contribution).toBeGreaterThan(0);

    // Aporte que completa a meta (4000 + 6000 = 10000)
    const contribRes = await request(app)
      .patch(`/api/v1/planning/goals/${goalId}/contribute?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: 6000 });

    expect(contribRes.status).toBe(200);
    expect(contribRes.body.data.current_amount).toBe(10000);
    expect(contribRes.body.data.status).toBe('completed');
    expect(contribRes.body.data.progress_percent).toBe(100);

    // Resgate maior que o saldo deve falhar com 400
    const badWithdraw = await request(app)
      .patch(`/api/v1/planning/goals/${goalId}/contribute?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: -15000 });
    expect(badWithdraw.status).toBe(400);

    // Resgate válido de 2000 reabre para active (8000 < 10000)
    const withdrawRes = await request(app)
      .patch(`/api/v1/planning/goals/${goalId}/contribute?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: -2000 });
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.data.current_amount).toBe(8000);
    expect(withdrawRes.body.data.status).toBe('active');

    // Contexto business não vê meta do contexto personal
    const businessOverview = await request(app)
      .get('/api/v1/planning/overview?context=business&year=2026&month=9')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(businessOverview.status).toBe(200);
    expect(businessOverview.body.data.goals).toHaveLength(0);

    // Usuário B não consegue aportar na meta do Usuário A
    const idorGoal = await request(app)
      .patch(`/api/v1/planning/goals/${goalId}/contribute`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ amount: 100 });
    expect(idorGoal.status).toBe(404);

    // Remove meta
    const deleteRes = await request(app)
      .delete(`/api/v1/planning/goals/${goalId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(deleteRes.status).toBe(200);
  });

  test('rejeita months fora do intervalo 1..12 em /forecast', async () => {
    const resZero = await request(app)
      .get('/api/v1/planning/forecast?context=personal&months=0')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(resZero.status).toBe(400);

    const resOver = await request(app)
      .get('/api/v1/planning/forecast?context=personal&months=24')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(resOver.status).toBe(400);
  });

  test('retorna projeção futura com parcelas, receitas previstas, baseline da reserva e isolamento', async () => {
    const now = new Date();
    const ymForOffset = (offset) => {
      const total = now.getFullYear() * 12 + now.getMonth() + offset;
      const y = Math.floor(total / 12);
      const m = String((total % 12) + 1).padStart(2, '0');
      return `${y}-${m}`;
    };

    const ym0 = ymForOffset(0);
    const ym1 = ymForOffset(1);
    const groupId = `grp_forecast_${suffix}`;

    const reserveGoal = await FinancialGoal.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Reserva de Emergência Pessoal',
      target_amount: 12000,
      current_amount: 3000,
      status: 'active'
    });

    await FinancialMovement.bulkCreate([
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catIncomeA.id,
        type: 'income',
        description: 'Receita Prevista Mês Atual',
        amount: 3000,
        movement_date: `${ym0}-25`,
        status: 'pending'
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpenseA.id,
        type: 'expense',
        description: 'Notebook',
        counterparty: 'Loja Tech',
        amount: 500,
        movement_date: `${ym0}-20`,
        status: 'pending',
        installment_group_id: groupId,
        installment_number: 1,
        total_installments: 2
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpenseA.id,
        type: 'expense',
        description: 'Notebook',
        counterparty: 'Loja Tech',
        amount: 500,
        movement_date: `${ym1}-20`,
        status: 'pending',
        installment_group_id: groupId,
        installment_number: 2,
        total_installments: 2
      },
      {
        user_id: userA.id,
        context: 'personal',
        financial_account_id: accPersonalA.id,
        category_id: catExpense2A.id,
        type: 'expense',
        description: 'Conta Avulsa Próx Mês',
        amount: 200,
        movement_date: `${ym1}-10`,
        status: 'pending'
      }
    ]);

    const forecastRes = await request(app)
      .get('/api/v1/planning/forecast?context=personal&months=3')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(forecastRes.status).toBe(200);
    const { data } = forecastRes.body;

    // Saldo atual: 2000 - 650 (Supermercado paid) - 120 (Cinema paid) = 1230
    expect(data.current_balance).toBe(1230);
    expect(data.months).toBe(3);
    expect(data.monthly_forecast).toHaveLength(3);

    // Mês 0: +3000 receita, -500 parcela => net +2500 => saldo 3730
    expect(data.monthly_forecast[0]).toMatchObject({
      ym: ym0,
      expected_income: 3000,
      expected_expense: 500,
      installment_expense: 500,
      other_expense: 0,
      net_flow: 2500,
      projected_ending_balance: 3730
    });

    // Mês 1: 0 receita, -500 parcela -200 avulsa = -700 => saldo 3030
    expect(data.monthly_forecast[1]).toMatchObject({
      ym: ym1,
      expected_income: 0,
      expected_expense: 700,
      installment_expense: 500,
      other_expense: 200,
      net_flow: -700,
      projected_ending_balance: 3030
    });

    // Planos parcelados ativos
    const plan = data.active_installment_plans.find((p) => p.installment_group_id === groupId);
    expect(plan).toBeDefined();
    expect(plan).toMatchObject({
      description: 'Notebook',
      counterparty: 'Loja Tech',
      remaining_installments: 2,
      total_installments: 2,
      next_installment_number: 1,
      monthly_amount: 500,
      total_remaining_amount: 1000,
      next_due_date: `${ym0}-20`,
      last_due_date: `${ym1}-20`
    });

    // Baseline da reserva de emergência identifica a meta existente e média de despesas
    expect(data.emergency_reserve_baseline.recommended_months).toBe(6);
    expect(data.emergency_reserve_baseline.avg_monthly_expense).toBeGreaterThanOrEqual(500);
    expect(data.emergency_reserve_baseline.existing_reserve_goal).toMatchObject({
      id: reserveGoal.id,
      name: 'Reserva de Emergência Pessoal',
      current_amount: 3000,
      target_amount: 12000
    });

    // Contexto business isolado
    const bizRes = await request(app)
      .get('/api/v1/planning/forecast?context=business&months=3')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(bizRes.status).toBe(200);
    expect(bizRes.body.data.current_balance).toBe(0);
    expect(bizRes.body.data.active_installment_plans).toHaveLength(0);
    expect(bizRes.body.data.emergency_reserve_baseline.existing_reserve_goal).toBeNull();

    // Usuário B isolado
    const userBRes = await request(app)
      .get('/api/v1/planning/forecast?context=personal&months=3')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(userBRes.status).toBe(200);
    expect(userBRes.body.data.current_balance).toBe(0);
    expect(userBRes.body.data.active_installment_plans).toHaveLength(0);
    expect(userBRes.body.data.emergency_reserve_baseline.existing_reserve_goal).toBeNull();
  });
});

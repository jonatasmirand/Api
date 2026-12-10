const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const { sequelize, User, FinancialAccount, Category, FinancialMovement } = require('../src/models');

describe('API /api/v1/categories e /api/v1/financial-movements', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  let accountPersonalA;
  let accountBusinessA;
  let accountPersonalB;

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  beforeAll(async () => {
    await sequelize.authenticate();

    userA = await User.create({
      name: 'CatMov User A',
      email: `test.cm.a.${suffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'CatMov User B',
      email: `test.cm.b.${suffix}@fingestao.test`,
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

    accountPersonalA = await FinancialAccount.create({
      user_id: userA.id,
      context: 'personal',
      name: 'Conta Pessoal A',
      type: 'checking',
      initial_balance: 1000,
      status: 'active'
    });

    accountBusinessA = await FinancialAccount.create({
      user_id: userA.id,
      context: 'business',
      name: 'Conta Empresarial A',
      type: 'checking',
      initial_balance: 5000,
      status: 'active'
    });

    accountPersonalB = await FinancialAccount.create({
      user_id: userB.id,
      context: 'personal',
      name: 'Conta Pessoal B',
      type: 'checking',
      initial_balance: 500,
      status: 'active'
    });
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

  it('deve exigir autenticação em categorias e movimentações', async () => {
    const res1 = await request(app).get('/api/v1/categories');
    expect(res1.status).toBe(401);

    const res2 = await request(app).get('/api/v1/financial-movements');
    expect(res2.status).toBe(401);
  });

  let catIncomeA;
  let catExpenseA;
  let catExpenseBizA;

  it('deve criar categorias, impedir duplicidade, isolar contextos e suportar seed-defaults idempotente', async () => {
    const incRes = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Salário',
        type: 'income',
        context: 'personal',
        color: '#2E9658'
      });
    expect(incRes.status).toBe(201);
    catIncomeA = incRes.body.data.category;

    // Duplicada no mesmo contexto/tipo
    const dupRes = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'salário',
        type: 'income',
        context: 'personal'
      });
    expect(dupRes.status).toBe(409);

    const expRes = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Mercado',
        type: 'expense',
        context: 'personal',
        color: '#EA580C'
      });
    expect(expRes.status).toBe(201);
    catExpenseA = expRes.body.data.category;

    const bizExpRes = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Fornecedores',
        type: 'expense',
        context: 'business'
      });
    expect(bizExpRes.status).toBe(201);
    catExpenseBizA = bizExpRes.body.data.category;

    // Seed defaults pessoal não duplica "Salário" já criada
    const seedRes = await request(app)
      .post('/api/v1/categories/seed-defaults')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ context: 'personal' });
    expect(seedRes.status).toBe(201);
    expect(seedRes.body.data.created_count).toBe(8);

    // Segunda chamada é idempotente
    const seedAgainRes = await request(app)
      .post('/api/v1/categories/seed-defaults')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ context: 'personal' });
    expect(seedAgainRes.status).toBe(201);
    expect(seedAgainRes.body.data.created_count).toBe(0);
  });

  let movementIncomeId;
  let movementExpenseId;

  it('deve validar criação de movimentações (valor positivo, compatibilidade de conta, contexto e tipo de categoria)', async () => {
    // Rejeita valor zero/negativo
    const badAmount = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        context: 'personal',
        type: 'expense',
        description: 'Valor inválido',
        amount: 0,
        movement_date: '2026-12-03'
      });
    expect(badAmount.status).toBe(400);

    // Rejeita conta de outro contexto
    const wrongContextAccount = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountBusinessA.id,
        context: 'personal',
        type: 'income',
        description: 'Conta errada',
        amount: 100,
        movement_date: '2026-12-03'
      });
    expect(wrongContextAccount.status).toBe(404);

    // Rejeita conta de outro usuário (anti-IDOR)
    const otherUserAccount = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalB.id,
        context: 'personal',
        type: 'income',
        description: 'IDOR conta',
        amount: 100,
        movement_date: '2026-12-03'
      });
    expect(otherUserAccount.status).toBe(404);

    // Rejeita categoria de despesa em lançamento de receita
    const wrongCategoryType = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'income',
        description: 'Categoria incompatível',
        amount: 100,
        movement_date: '2026-12-03'
      });
    expect(wrongCategoryType.status).toBe(400);

    // Cria receita paga
    const incMov = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catIncomeA.id,
        context: 'personal',
        type: 'income',
        description: 'Salário Dezembro',
        amount: 5000,
        movement_date: '2026-12-01',
        status: 'paid'
      });
    expect(incMov.status).toBe(201);
    movementIncomeId = incMov.body.data.movement.id;

    // Cria despesa paga e uma despesa pendente
    const expMov = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'expense',
        description: 'Supermercado',
        amount: 650.5,
        movement_date: '2026-12-02',
        status: 'paid'
      });
    expect(expMov.status).toBe(201);
    movementExpenseId = expMov.body.data.movement.id;

    const pendingExp = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'expense',
        description: 'Compra agendada',
        amount: 200,
        movement_date: '2026-12-10',
        status: 'pending'
      });
    expect(pendingExp.status).toBe(201);

    // Cria despesa empresarial (não deve misturar com pessoal)
    const bizMov = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountBusinessA.id,
        category_id: catExpenseBizA.id,
        context: 'business',
        type: 'expense',
        description: 'Compra de insumos PJ',
        amount: 1200,
        movement_date: '2026-12-02',
        status: 'paid'
      });
    expect(bizMov.status).toBe(201);
  });

  it('deve calcular resumo por contexto, proteger saldo inicial da conta com movimentações e impedir acesso de outro usuário', async () => {
    const listPersonal = await request(app)
      .get('/api/v1/financial-movements?context=personal&dateFrom=2026-12-01&dateTo=2026-12-31')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(listPersonal.status).toBe(200);
    expect(listPersonal.body.data.length).toBe(3);
    expect(listPersonal.body.summary).toMatchObject({
      total_income: 5000,
      total_expense: 650.5,
      net_balance: 4349.5,
      pending_income: 0,
      pending_expense: 200,
      count: 3
    });

    // Regra Etapa 1 #6: conta com movimentações não pode ter saldo inicial alterado arbitrariamente
    const changeInitialRes = await request(app)
      .put(`/api/v1/financial-accounts/${accountPersonalA.id}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ initial_balance: 9999 });
    expect(changeInitialRes.status).toBe(400);

    // Categoria em uso não pode mudar de tipo
    const changeCatTypeRes = await request(app)
      .put(`/api/v1/categories/${catIncomeA.id}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ type: 'expense' });
    expect(changeCatTypeRes.status).toBe(400);

    // Anti-IDOR em movimentação
    const idorGet = await request(app)
      .get(`/api/v1/financial-movements/${movementIncomeId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(idorGet.status).toBe(404);

    // Alteração de status e exclusão de lançamento manual
    const statusRes = await request(app)
      .patch(`/api/v1/financial-movements/${movementExpenseId}/status?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'pending' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.movement.status).toBe('pending');

    const delRes = await request(app)
      .delete(`/api/v1/financial-movements/${movementExpenseId}?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delRes.status).toBe(200);
  });

  it('deve cadastrar despesas parceladas mensalmente (por parcela e por valor total) e suportar exclusão por escopo', async () => {
    // Bloqueia parcelamento em receita
    const badIncomeInst = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        context: 'personal',
        type: 'income',
        description: 'Receita parcelada inválida',
        amount: 500,
        movement_date: '2026-01-15',
        total_installments: 3
      });
    expect(badIncomeInst.status).toBe(400);

    // Carro: 10 parcelas mensais de R$ 1.200,00 começando em 31/01/2026 (testa clamp de fim de mês)
    const carroRes = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'expense',
        description: 'Carro',
        amount: 1200,
        movement_date: '2026-01-31',
        status: 'paid',
        total_installments: 10,
        installment_value_mode: 'per_installment'
      });

    expect(carroRes.status).toBe(201);
    expect(carroRes.body.data.total_installments).toBe(10);
    expect(carroRes.body.data.movements.length).toBe(10);
    expect(carroRes.body.data.movements[0]).toMatchObject({
      description: 'Carro',
      amount: 1200,
      movement_date: '2026-01-31',
      status: 'paid',
      installment_number: 1,
      total_installments: 10
    });
    expect(carroRes.body.data.movements[1]).toMatchObject({
      movement_date: '2026-02-28',
      status: 'pending',
      installment_number: 2
    });
    expect(carroRes.body.data.movements[2].movement_date).toBe('2026-03-31');

    // Televisão: R$ 1.000,00 total dividido em 3 parcelas (centavos exatos: 333.34 + 333.33 + 333.33)
    const tvRes = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'expense',
        description: 'Televisão',
        amount: 1000,
        movement_date: '2026-05-10',
        status: 'pending',
        total_installments: 3,
        installment_value_mode: 'total'
      });

    expect(tvRes.status).toBe(201);
    expect(tvRes.body.data.movements.map((m) => m.amount)).toEqual([333.34, 333.33, 333.33]);
    expect(tvRes.body.data.movements.map((m) => m.movement_date)).toEqual([
      '2026-05-10',
      '2026-06-10',
      '2026-07-10'
    ]);

    // Excluir "upcoming" a partir da parcela 2 do Carro (remove 9 parcelas, preserva parcela 1)
    const secondCarroId = carroRes.body.data.movements[1].id;
    const delUpcomingRes = await request(app)
      .delete(`/api/v1/financial-movements/${secondCarroId}?context=personal&scope=upcoming`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delUpcomingRes.status).toBe(200);
    expect(delUpcomingRes.body.data.deleted_count).toBe(9);

    const remainingCarro = await FinancialMovement.count({
      where: { installment_group_id: carroRes.body.data.installment_group_id }
    });
    expect(remainingCarro).toBe(1);

    // Excluir "all" da Televisão (remove todas as 3 parcelas)
    const firstTvId = tvRes.body.data.movements[0].id;
    const delAllTvRes = await request(app)
      .delete(`/api/v1/financial-movements/${firstTvId}?context=personal&scope=all`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delAllTvRes.status).toBe(200);
    expect(delAllTvRes.body.data.deleted_count).toBe(3);
  });

  it('deve suportar contas a pagar e receber com fornecedor/cliente, filtro de vencidas e quitação com paid_at', async () => {
    // Cria conta vencida (passado) e conta futura
    const overdueRes = await request(app)
      .post('/api/v1/financial-movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        financial_account_id: accountPersonalA.id,
        category_id: catExpenseA.id,
        context: 'personal',
        type: 'expense',
        description: 'Conta de Luz',
        counterparty: 'ENEL Distribuição',
        amount: 185.4,
        movement_date: '2025-01-10',
        status: 'pending'
      });
    expect(overdueRes.status).toBe(201);
    expect(overdueRes.body.data.movement.counterparty).toBe('ENEL Distribuição');
    expect(overdueRes.body.data.movement.paid_at).toBeNull();

    const overdueId = overdueRes.body.data.movement.id;

    // Lista apenas em atraso com ordenação por vencimento
    const listOverdue = await request(app)
      .get('/api/v1/financial-movements?context=personal&dueFilter=overdue&sort=due_asc')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listOverdue.status).toBe(200);
    expect(listOverdue.body.data.some((m) => m.id === overdueId)).toBe(true);
    expect(listOverdue.body.summary.overdue_payable_count).toBeGreaterThanOrEqual(1);
    expect(listOverdue.body.summary.overdue_payable_total).toBeGreaterThanOrEqual(185.4);

    // Quita a conta (marca como paid -> preenche paid_at)
    const settleRes = await request(app)
      .patch(`/api/v1/financial-movements/${overdueId}/status?context=personal`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'paid' });
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.data.movement.status).toBe('paid');
    expect(settleRes.body.data.movement.paid_at).not.toBeNull();
  });
});

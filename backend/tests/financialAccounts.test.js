const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const { sequelize, User, FinancialAccount } = require('../src/models');

describe('API /api/v1/financial-accounts', () => {
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  const createdAccountIds = [];

  beforeAll(async () => {
    await sequelize.authenticate();

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    userA = await User.create({
      name: 'Teste Contas A',
      email: `test.fa.a.${suffix}@fingestao.test`,
      password: 'Password123',
      role: 'people',
      status: 'active',
      email_verified: true
    });

    userB = await User.create({
      name: 'Teste Contas B',
      email: `test.fa.b.${suffix}@fingestao.test`,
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
  });

  afterAll(async () => {
    if (createdAccountIds.length > 0) {
      await FinancialAccount.destroy({ where: { id: createdAccountIds } });
    }
    if (userA) {
      await FinancialAccount.destroy({ where: { user_id: userA.id } });
      await User.destroy({ where: { id: userA.id } });
    }
    if (userB) {
      await FinancialAccount.destroy({ where: { user_id: userB.id } });
      await User.destroy({ where: { id: userB.id } });
    }
    await sequelize.close();
  });

  // 12. Operações sem autenticação
  describe('Autenticação obrigatória', () => {
    it('deve bloquear listagem, cadastro, consulta, edição, arquivamento e restauração sem token', async () => {
      const listRes = await request(app).get('/api/v1/financial-accounts');
      expect(listRes.status).toBe(401);

      const createRes = await request(app).post('/api/v1/financial-accounts').send({
        name: 'Conta Sem Auth',
        type: 'checking',
        context: 'personal'
      });
      expect(createRes.status).toBe(401);

      const getRes = await request(app).get('/api/v1/financial-accounts/1');
      expect(getRes.status).toBe(401);

      const putRes = await request(app).put('/api/v1/financial-accounts/1').send({ name: 'X' });
      expect(putRes.status).toBe(401);

      const archiveRes = await request(app).patch('/api/v1/financial-accounts/1/archive');
      expect(archiveRes.status).toBe(401);

      const restoreRes = await request(app).patch('/api/v1/financial-accounts/1/restore');
      expect(restoreRes.status).toBe(401);
    });
  });

  // 1, 2, 3, 4. Cadastro e validações
  describe('POST /api/v1/financial-accounts', () => {
    it('1. deve cadastrar uma conta financeira com sucesso e ignorar user_id externo', async () => {
      const res = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          user_id: userB.id, // deve ser ignorado pelo backend
          name: 'Nubank Pessoal',
          type: 'checking',
          context: 'personal',
          institution: 'Nubank',
          initial_balance: 1500.5,
          color: '#820AD1',
          description: 'Conta principal do dia a dia'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.account).toMatchObject({
        user_id: userA.id,
        name: 'Nubank Pessoal',
        type: 'checking',
        context: 'personal',
        institution: 'Nubank',
        initial_balance: 1500.5,
        color: '#820AD1',
        status: 'active'
      });

      createdAccountIds.push(res.body.data.account.id);
    });

    it('2. deve rejeitar cadastro sem nome', async () => {
      const res = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          type: 'checking',
          context: 'personal',
          initial_balance: 100
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation error');
    });

    it('3. deve rejeitar cadastro com tipo inválido', async () => {
      const res = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Conta Tipo Inválido',
          type: 'crypto_wallet',
          context: 'personal',
          initial_balance: 100
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation error');
    });

    it('4. deve rejeitar cadastro com saldo inicial inválido (negativo ou texto)', async () => {
      const negativeRes = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Conta Saldo Negativo',
          type: 'cash',
          context: 'personal',
          initial_balance: -50
        });
      expect(negativeRes.status).toBe(400);

      const textRes = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Conta Saldo Texto',
          type: 'cash',
          context: 'personal',
          initial_balance: 'mil reais'
        });
      expect(textRes.status).toBe(400);
    });
  });

  // 5, 6, 7. Listagem por usuário, separação de contexto e isolamento (IDOR)
  describe('Listagem, separação de contextos e isolamento entre usuários', () => {
    let businessAccountA;
    let personalAccountB;

    beforeAll(async () => {
      const resBizA = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Conta PJ Banco do Brasil',
          type: 'checking',
          context: 'business',
          institution: 'Banco do Brasil',
          initial_balance: 3200
        });
      businessAccountA = resBizA.body.data.account;
      createdAccountIds.push(businessAccountA.id);

      const resPersB = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          name: 'Carteira Usuário B',
          type: 'cash',
          context: 'personal',
          initial_balance: 150
        });
      personalAccountB = resPersB.body.data.account;
      createdAccountIds.push(personalAccountB.id);
    });

    it('5 e 6. deve listar contas por usuário separando estritamente contexto pessoal e empresarial', async () => {
      const personalRes = await request(app)
        .get('/api/v1/financial-accounts?context=personal')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(personalRes.status).toBe(200);
      expect(personalRes.body.data.length).toBe(1);
      expect(personalRes.body.data[0].name).toBe('Nubank Pessoal');
      expect(personalRes.body.summary).toMatchObject({
        total_initial_balance: 1500.5,
        active_count: 1,
        archived_count: 0
      });

      const businessRes = await request(app)
        .get('/api/v1/financial-accounts?context=business')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(businessRes.status).toBe(200);
      expect(businessRes.body.data.length).toBe(1);
      expect(businessRes.body.data[0].name).toBe('Conta PJ Banco do Brasil');
      expect(businessRes.body.summary).toMatchObject({
        total_initial_balance: 3200,
        active_count: 1,
        archived_count: 0
      });

      // Não deve retornar conta de outro contexto ao consultar por ID com contexto divergente
      const crossContextRes = await request(app)
        .get(`/api/v1/financial-accounts/${businessAccountA.id}?context=personal`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(crossContextRes.status).toBe(404);
    });

    it('7. deve impedir acesso, edição, arquivamento e restauração de conta de outro usuário (anti-IDOR)', async () => {
      const getRes = await request(app)
        .get(`/api/v1/financial-accounts/${personalAccountB.id}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(getRes.status).toBe(404);

      const putRes = await request(app)
        .put(`/api/v1/financial-accounts/${personalAccountB.id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Tentativa Invasão' });
      expect(putRes.status).toBe(404);

      const archiveRes = await request(app)
        .patch(`/api/v1/financial-accounts/${personalAccountB.id}/archive`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(archiveRes.status).toBe(404);

      const restoreRes = await request(app)
        .patch(`/api/v1/financial-accounts/${personalAccountB.id}/restore`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(restoreRes.status).toBe(404);
    });
  });

  // 8, 9, 10, 11. Edição, Arquivamento, Restauração e Conta Inexistente
  describe('Edição, arquivamento, restauração e conta inexistente', () => {
    let targetAccountId;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/v1/financial-accounts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Poupança Reserva',
          type: 'savings',
          context: 'personal',
          institution: 'Caixa',
          initial_balance: 500
        });
      targetAccountId = res.body.data.account.id;
      createdAccountIds.push(targetAccountId);
    });

    it('8. deve editar dados da conta e impedir alteração de contexto', async () => {
      const changeCtxRes = await request(app)
        .put(`/api/v1/financial-accounts/${targetAccountId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ context: 'business' });
      expect(changeCtxRes.status).toBe(400);

      const updateRes = await request(app)
        .put(`/api/v1/financial-accounts/${targetAccountId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Poupança Emergência',
          institution: 'Caixa Econômica',
          initial_balance: 750.25,
          color: '#2563EB',
          description: 'Reserva de emergência'
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.account).toMatchObject({
        name: 'Poupança Emergência',
        institution: 'Caixa Econômica',
        initial_balance: 750.25,
        color: '#2563EB',
        context: 'personal'
      });
    });

    it('9. deve arquivar a conta sem excluir fisicamente e impedir edição enquanto arquivada', async () => {
      const archiveRes = await request(app)
        .patch(`/api/v1/financial-accounts/${targetAccountId}/archive`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.data.account.status).toBe('archived');

      // Confirma que ainda existe no banco
      const dbRecord = await FinancialAccount.findByPk(targetAccountId);
      expect(dbRecord).not.toBeNull();
      expect(dbRecord.status).toBe('archived');

      // Impede edição enquanto arquivada
      const editArchivedRes = await request(app)
        .put(`/api/v1/financial-accounts/${targetAccountId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Tentativa Edição Arquivada' });
      expect(editArchivedRes.status).toBe(400);
    });

    it('10. deve restaurar uma conta arquivada', async () => {
      const restoreRes = await request(app)
        .patch(`/api/v1/financial-accounts/${targetAccountId}/restore`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.data.account.status).toBe('active');
    });

    it('11. deve retornar 404 ao consultar conta inexistente', async () => {
      const res = await request(app)
        .get('/api/v1/financial-accounts/99999999')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(404);
    });
  });
});

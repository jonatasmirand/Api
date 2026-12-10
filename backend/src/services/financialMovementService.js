const { Op, fn, col } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const { Category, FinancialAccount, FinancialMovement, sequelize } = require('../models');
const { ServiceError } = require('./financialAccountService');

const getLikeOperator = () => (sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like);
const roundMonetary = (value) => Math.round(Number(value) * 100) / 100;

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Soma meses a uma data YYYY-MM-DD preservando o último dia do mês quando necessário
 * (ex.: 2026-01-31 + 1 mês => 2026-02-28; + 2 meses => 2026-03-31).
 */
function addMonthsClamped(isoDate, monthsToAdd) {
  const [yearStr, monthStr, dayStr] = String(isoDate).split('-');
  const year = parseInt(yearStr, 10);
  const monthIndex = parseInt(monthStr, 10) - 1;
  const day = parseInt(dayStr, 10);

  const totalMonths = year * 12 + monthIndex + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = totalMonths % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  const y = String(targetYear).padStart(4, '0');
  const m = String(targetMonthIndex + 1).padStart(2, '0');
  const d = String(clampedDay).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calcula o valor de cada parcela evitando erro de arredondamento de ponto flutuante.
 */
function buildInstallmentAmounts(amount, totalInstallments, mode = 'per_installment') {
  if (mode === 'total') {
    const totalCents = Math.round(Number(amount) * 100);
    const baseCents = Math.floor(totalCents / totalInstallments);
    const remainder = totalCents - baseCents * totalInstallments;
    if (baseCents <= 0) {
      throw new ServiceError(
        'O valor total informado é muito baixo para ser dividido nesta quantidade de parcelas.',
        400,
        'Installment amount too low'
      );
    }
    return Array.from({ length: totalInstallments }, (_, idx) => {
      const cents = baseCents + (idx < remainder ? 1 : 0);
      return Number((cents / 100).toFixed(2));
    });
  }

  const perInstallment = roundMonetary(amount);
  return Array.from({ length: totalInstallments }, () => perInstallment);
}

const MOVEMENT_INCLUDES = [
  {
    model: FinancialAccount,
    as: 'account',
    attributes: ['id', 'name', 'type', 'institution', 'color', 'origin', 'status']
  },
  {
    model: Category,
    as: 'category',
    attributes: ['id', 'name', 'type', 'color', 'status']
  }
];

class FinancialMovementService {
  async findOwnedMovement(userId, movementId, context) {
    const where = { id: movementId, user_id: userId };
    if (context) {
      where.context = context;
    }

    const movement = await FinancialMovement.findOne({
      where,
      include: MOVEMENT_INCLUDES
    });

    if (!movement) {
      throw new ServiceError('Lançamento financeiro não encontrado.', 404, 'Not found');
    }

    return movement;
  }

  async validateAccountRelation(userId, accountId, context) {
    const account = await FinancialAccount.findOne({
      where: {
        id: accountId,
        user_id: userId,
        context
      }
    });

    if (!account) {
      throw new ServiceError(
        'Conta financeira não encontrada neste contexto.',
        404,
        'Account not found'
      );
    }

    if (account.status !== 'active') {
      throw new ServiceError(
        'Não é possível registrar ou mover lançamentos para uma conta arquivada.',
        400,
        'Account archived'
      );
    }

    return account;
  }

  async validateCategoryRelation(userId, categoryId, context, movementType) {
    if (categoryId === null || categoryId === undefined) return null;

    const category = await Category.findOne({
      where: {
        id: categoryId,
        user_id: userId,
        context
      }
    });

    if (!category) {
      throw new ServiceError(
        'Categoria não encontrada neste contexto.',
        404,
        'Category not found'
      );
    }

    if (category.status !== 'active') {
      throw new ServiceError(
        'Não é possível utilizar uma categoria arquivada.',
        400,
        'Category archived'
      );
    }

    if (category.type !== movementType) {
      throw new ServiceError(
        movementType === 'income'
          ? 'Selecione uma categoria do tipo Receita para este lançamento.'
          : 'Selecione uma categoria do tipo Despesa para este lançamento.',
        400,
        'Category type mismatch'
      );
    }

    return category;
  }

  async listByUser(userId, filters = {}) {
    const {
      context,
      type,
      status,
      dueFilter,
      sort = 'date_desc',
      financialAccountId,
      categoryId,
      dateFrom,
      dateTo,
      search,
      page = 1,
      limit = 20
    } = filters;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (parsedPage - 1) * parsedLimit;
    const todayIso = getTodayIsoDate();

    const where = { user_id: userId };
    if (context) where.context = context;
    if (type) where.type = type;
    if (status) where.status = status;
    if (financialAccountId) where.financial_account_id = financialAccountId;
    if (categoryId) where.category_id = categoryId;

    if (dateFrom || dateTo) {
      where.movement_date = {};
      if (dateFrom) where.movement_date[Op.gte] = dateFrom;
      if (dateTo) where.movement_date[Op.lte] = dateTo;
    }

    if (search && search.trim()) {
      const likeOp = getLikeOperator();
      const term = `%${search.trim()}%`;
      where[Op.or] = [
        { description: { [likeOp]: term } },
        { counterparty: { [likeOp]: term } },
        { notes: { [likeOp]: term } }
      ];
    }

    // Resumo usa o escopo de período/conta/categoria/busca, ignorando filtro de tipo e dueFilter
    const summaryWhere = { ...where };
    delete summaryWhere.type;

    // Aplica filtro de vencimento (usado em Contas a Pagar e Receber)
    if (dueFilter === 'overdue') {
      where.status = 'pending';
      where.movement_date = { ...(where.movement_date || {}), [Op.lt]: todayIso };
    } else if (dueFilter === 'due_today') {
      where.status = 'pending';
      where.movement_date = todayIso;
    } else if (dueFilter === 'upcoming') {
      where.status = 'pending';
      where.movement_date = { ...(where.movement_date || {}), [Op.gt]: todayIso };
    } else if (dueFilter === 'paid') {
      where.status = 'paid';
    }

    const order =
      sort === 'due_asc'
        ? [
            ['movement_date', 'ASC'],
            ['id', 'ASC']
          ]
        : [
            ['movement_date', 'DESC'],
            ['id', 'DESC']
          ];

    const overdueScopeWhere = { user_id: userId, status: 'pending', movement_date: { [Op.lt]: todayIso } };
    if (context) overdueScopeWhere.context = context;

    const [{ count, rows }, summaryRows, overdueRows] = await Promise.all([
      FinancialMovement.findAndCountAll({
        where,
        include: MOVEMENT_INCLUDES,
        limit: parsedLimit,
        offset,
        order
      }),
      FinancialMovement.findAll({
        where: summaryWhere,
        attributes: [
          'type',
          'status',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['type', 'status'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: overdueScopeWhere,
        attributes: [
          'type',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['type'],
        raw: true
      })
    ]);

    let totalIncome = 0;
    let totalExpense = 0;
    let pendingIncome = 0;
    let pendingExpense = 0;
    let pendingIncomeCount = 0;
    let pendingExpenseCount = 0;
    let activeCount = 0;

    for (const row of summaryRows) {
      const val = Number(row.total || 0);
      const cnt = Number(row.count || 0);
      if (row.status === 'canceled') continue;

      activeCount += cnt;
      if (row.type === 'income') {
        if (row.status === 'paid') totalIncome = roundMonetary(totalIncome + val);
        if (row.status === 'pending') {
          pendingIncome = roundMonetary(pendingIncome + val);
          pendingIncomeCount += cnt;
        }
      } else if (row.type === 'expense') {
        if (row.status === 'paid') totalExpense = roundMonetary(totalExpense + val);
        if (row.status === 'pending') {
          pendingExpense = roundMonetary(pendingExpense + val);
          pendingExpenseCount += cnt;
        }
      }
    }

    let overduePayableTotal = 0;
    let overduePayableCount = 0;
    let overdueReceivableTotal = 0;
    let overdueReceivableCount = 0;

    for (const row of overdueRows) {
      const val = Number(row.total || 0);
      const cnt = Number(row.count || 0);
      if (row.type === 'expense') {
        overduePayableTotal = roundMonetary(val);
        overduePayableCount = cnt;
      } else if (row.type === 'income') {
        overdueReceivableTotal = roundMonetary(val);
        overdueReceivableCount = cnt;
      }
    }

    return {
      movements: rows.map((m) => m.toJSON()),
      pagination: {
        total: count,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.max(1, Math.ceil(count / parsedLimit))
      },
      summary: {
        total_income: totalIncome,
        total_expense: totalExpense,
        net_balance: roundMonetary(totalIncome - totalExpense),
        pending_income: pendingIncome,
        pending_expense: pendingExpense,
        pending_income_count: pendingIncomeCount,
        pending_expense_count: pendingExpenseCount,
        overdue_payable_total: overduePayableTotal,
        overdue_payable_count: overduePayableCount,
        overdue_receivable_total: overdueReceivableTotal,
        overdue_receivable_count: overdueReceivableCount,
        count: activeCount
      }
    };
  }

  async getById(userId, movementId, context) {
    const movement = await this.findOwnedMovement(userId, movementId, context);
    return movement.toJSON();
  }

  async create(userId, payload) {
    await this.validateAccountRelation(userId, payload.financial_account_id, payload.context);
    await this.validateCategoryRelation(
      userId,
      payload.category_id,
      payload.context,
      payload.type
    );

    const totalInstallments = payload.total_installments ? Number(payload.total_installments) : 1;

    if (totalInstallments > 1 && payload.type !== 'expense') {
      throw new ServiceError(
        'O parcelamento mensal está disponível apenas para despesas.',
        400,
        'Installments only for expenses'
      );
    }

    if (totalInstallments <= 1) {
      const initialStatus = payload.status || 'paid';
      const created = await FinancialMovement.create({
        user_id: userId,
        financial_account_id: payload.financial_account_id,
        category_id: payload.category_id || null,
        context: payload.context,
        type: payload.type,
        origin: 'manual',
        description: payload.description.trim(),
        counterparty: payload.counterparty ? payload.counterparty.trim() : null,
        amount: roundMonetary(payload.amount),
        movement_date: payload.movement_date,
        status: initialStatus,
        paid_at: initialStatus === 'paid' ? new Date() : null,
        notes: payload.notes ? payload.notes.trim() : null
      });

      const full = await this.findOwnedMovement(userId, created.id, payload.context);
      return {
        movement: full.toJSON(),
        movements: null,
        installment_group_id: null,
        total_installments: 1
      };
    }

    const amounts = buildInstallmentAmounts(
      payload.amount,
      totalInstallments,
      payload.installment_value_mode || 'per_installment'
    );
    const groupId = uuidv4();
    const firstStatus = payload.status || 'pending';
    const cleanDescription = payload.description.trim();
    const cleanCounterparty = payload.counterparty ? payload.counterparty.trim() : null;
    const cleanNotes = payload.notes ? payload.notes.trim() : null;

    const createdIds = await sequelize.transaction(async (transaction) => {
      const recordsToCreate = amounts.map((installmentAmount, index) => {
        const itemStatus = index === 0 ? firstStatus : 'pending';
        return {
          user_id: userId,
          financial_account_id: payload.financial_account_id,
          category_id: payload.category_id || null,
          context: payload.context,
          type: payload.type,
          origin: 'manual',
          description: cleanDescription,
          counterparty: cleanCounterparty,
          amount: installmentAmount,
          movement_date: addMonthsClamped(payload.movement_date, index),
          status: itemStatus,
          paid_at: itemStatus === 'paid' ? new Date() : null,
          notes: cleanNotes,
          installment_group_id: groupId,
          installment_number: index + 1,
          total_installments: totalInstallments
        };
      });

      const inserted = await FinancialMovement.bulkCreate(recordsToCreate, {
        transaction,
        returning: true
      });
      return inserted.map((r) => r.id);
    });

    const createdMovements = await FinancialMovement.findAll({
      where: { id: createdIds, user_id: userId },
      include: MOVEMENT_INCLUDES,
      order: [['installment_number', 'ASC']]
    });

    const serialized = createdMovements.map((m) => m.toJSON());

    return {
      movement: serialized[0],
      movements: serialized,
      installment_group_id: groupId,
      total_installments: totalInstallments
    };
  }

  async update(userId, movementId, payload, context) {
    const movement = await this.findOwnedMovement(userId, movementId, context);

    if (payload.context !== undefined && payload.context !== movement.context) {
      throw new ServiceError(
        'Não é permitido alterar o contexto de um lançamento já cadastrado.',
        400,
        'Context change not allowed'
      );
    }

    const nextType = payload.type || movement.type;
    const nextAccountId =
      payload.financial_account_id !== undefined
        ? payload.financial_account_id
        : movement.financial_account_id;
    const nextCategoryId =
      payload.category_id !== undefined ? payload.category_id : movement.category_id;

    if (payload.financial_account_id !== undefined && nextAccountId !== movement.financial_account_id) {
      await this.validateAccountRelation(userId, nextAccountId, movement.context);
    }

    if (
      payload.category_id !== undefined ||
      (payload.type !== undefined && payload.type !== movement.type)
    ) {
      await this.validateCategoryRelation(userId, nextCategoryId, movement.context, nextType);
    }

    const updateData = {};
    if (payload.financial_account_id !== undefined) {
      updateData.financial_account_id = nextAccountId;
    }
    if (payload.category_id !== undefined) updateData.category_id = nextCategoryId;
    if (payload.type !== undefined) updateData.type = nextType;
    if (payload.description !== undefined) updateData.description = payload.description.trim();
    if (payload.counterparty !== undefined) {
      updateData.counterparty = payload.counterparty ? payload.counterparty.trim() : null;
    }
    if (payload.amount !== undefined) updateData.amount = roundMonetary(payload.amount);
    if (payload.movement_date !== undefined) updateData.movement_date = payload.movement_date;
    if (payload.status !== undefined) {
      updateData.status = payload.status;
      updateData.paid_at = payload.status === 'paid' ? movement.paid_at || new Date() : null;
    }
    if (payload.notes !== undefined) updateData.notes = payload.notes ? payload.notes.trim() : null;

    await movement.update(updateData);
    const reloaded = await this.findOwnedMovement(userId, movement.id, movement.context);
    return reloaded.toJSON();
  }

  async updateStatus(userId, movementId, status, context, financialAccountId = null) {
    const movement = await this.findOwnedMovement(userId, movementId, context);
    const updateData = {
      status,
      paid_at: status === 'paid' ? new Date() : null
    };

    if (financialAccountId && financialAccountId !== movement.financial_account_id) {
      await this.validateAccountRelation(userId, financialAccountId, movement.context);
      updateData.financial_account_id = financialAccountId;
    }

    await movement.update(updateData);
    const reloaded = await this.findOwnedMovement(userId, movement.id, movement.context);
    return reloaded.toJSON();
  }

  async delete(userId, movementId, context, scope = 'single') {
    const movement = await this.findOwnedMovement(userId, movementId, context);
    if (movement.origin === 'open_finance') {
      throw new ServiceError(
        'Lançamentos originados do Open Finance não podem ser excluídos fisicamente; marque como cancelado.',
        400,
        'Open Finance movement protected'
      );
    }

    if (movement.installment_group_id && (scope === 'upcoming' || scope === 'all')) {
      const where = {
        user_id: userId,
        installment_group_id: movement.installment_group_id,
        origin: 'manual'
      };

      if (scope === 'upcoming' && movement.installment_number) {
        where.installment_number = { [Op.gte]: movement.installment_number };
      }

      const deletedCount = await FinancialMovement.destroy({ where });
      return { deleted: true, deleted_count: deletedCount, scope };
    }

    await movement.destroy();
    return { deleted: true, deleted_count: 1, scope: 'single' };
  }
}

module.exports = {
  financialMovementService: new FinancialMovementService()
};

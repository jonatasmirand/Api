const { Op, fn, col } = require('sequelize');
const {
  Budget,
  Category,
  FinancialAccount,
  FinancialGoal,
  FinancialMovement
} = require('../models');
const { ServiceError } = require('./financialAccountService');

const roundMonetary = (value) => Math.round(Number(value || 0) * 100) / 100;

function getMonthBounds(year, month1Based) {
  const lastDay = new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  const ym = `${String(year).padStart(4, '0')}-${String(month1Based).padStart(2, '0')}`;
  return {
    ym,
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`
  };
}

function shiftYearMonth(year, month1Based, deltaMonths) {
  const total = year * 12 + (month1Based - 1) + deltaMonths;
  return {
    year: Math.floor(total / 12),
    month: (total % 12) + 1
  };
}

function calculateMonthsUntil(targetDateIso) {
  if (!targetDateIso) return null;
  const now = new Date();
  const [yStr, mStr, dStr] = String(targetDateIso).split('-');
  const targetYear = parseInt(yStr, 10);
  const targetMonth = parseInt(mStr, 10);
  const targetDay = parseInt(dStr, 10);

  if (!targetYear || !targetMonth || !targetDay) return null;

  const targetDate = new Date(targetYear, targetMonth - 1, targetDay);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (targetDate <= today) return 0;

  const diffMonths =
    (targetYear - now.getFullYear()) * 12 +
    (targetMonth - (now.getMonth() + 1)) +
    (targetDay >= now.getDate() ? 1 : 0);

  return Math.max(1, diffMonths);
}

function enrichGoal(goal) {
  const json = typeof goal.toJSON === 'function' ? goal.toJSON() : { ...goal };
  const target = roundMonetary(json.target_amount);
  const current = roundMonetary(json.current_amount);
  const remaining = roundMonetary(Math.max(0, target - current));
  const progressPercent = target > 0 ? Math.round((current / target) * 1000) / 10 : 0;
  const monthsRemaining = calculateMonthsUntil(json.target_date);
  const suggestedMonthly =
    remaining > 0 && monthsRemaining && monthsRemaining > 0
      ? roundMonetary(remaining / monthsRemaining)
      : null;

  return {
    ...json,
    target_amount: target,
    current_amount: current,
    remaining_amount: remaining,
    progress_percent: progressPercent,
    months_remaining: monthsRemaining,
    suggested_monthly_contribution: suggestedMonthly
  };
}

class PlanningService {
  async validateExpenseCategory(userId, categoryId, context) {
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
        'Não é possível definir orçamento para uma categoria arquivada.',
        400,
        'Category archived'
      );
    }

    if (category.type !== 'expense') {
      throw new ServiceError(
        'Orçamentos mensais só podem ser definidos para categorias do tipo Despesa.',
        400,
        'Invalid category type'
      );
    }

    return category;
  }

  async getOverview(userId, options = {}) {
    const now = new Date();
    const context = options.context || 'personal';
    const targetYear = options.year || now.getFullYear();
    const targetMonth = options.month || now.getMonth() + 1;
    const bounds = getMonthBounds(targetYear, targetMonth);

    const [budgets, expenseRows, goals] = await Promise.all([
      Budget.findAll({
        where: {
          user_id: userId,
          context,
          year: targetYear,
          month: targetMonth
        },
        include: [
          {
            model: Category,
            as: 'category',
            attributes: ['id', 'name', 'color', 'type', 'status']
          }
        ],
        order: [['planned_amount', 'DESC'], ['id', 'ASC']]
      }),
      FinancialMovement.findAll({
        where: {
          user_id: userId,
          context,
          type: 'expense',
          movement_date: { [Op.between]: [bounds.start, bounds.end] }
        },
        attributes: [
          'category_id',
          'status',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['category_id', 'status'],
        raw: true
      }),
      FinancialGoal.findAll({
        where: {
          user_id: userId,
          context
        },
        order: [
          ['status', 'ASC'],
          ['created_at', 'DESC']
        ]
      })
    ]);

    // Agrupa despesas reais por categoria
    const spentByCategory = new Map();
    let totalSpentAllExpenses = 0;

    for (const row of expenseRows) {
      const key =
        row.category_id !== null && row.category_id !== undefined
          ? Number(row.category_id)
          : null;
      const entry = spentByCategory.get(key) || { paid: 0, pending: 0, total: 0, count: 0 };
      const amount = roundMonetary(row.total);
      const count = Number(row.count || 0);

      if (row.status === 'paid') {
        entry.paid = roundMonetary(entry.paid + amount);
      } else {
        entry.pending = roundMonetary(entry.pending + amount);
      }
      entry.total = roundMonetary(entry.paid + entry.pending);
      entry.count += count;
      spentByCategory.set(key, entry);
      totalSpentAllExpenses = roundMonetary(totalSpentAllExpenses + amount);
    }

    const budgetedCategoryIds = new Set();
    let totalPlanned = 0;
    let totalSpentBudgeted = 0;
    let exceededCount = 0;
    let warningCount = 0;

    const enrichedBudgets = budgets.map((budget) => {
      const json = budget.toJSON();
      budgetedCategoryIds.add(json.category_id);

      const spent = spentByCategory.get(json.category_id) || {
        paid: 0,
        pending: 0,
        total: 0,
        count: 0
      };

      const planned = roundMonetary(json.planned_amount);
      const remaining = roundMonetary(planned - spent.total);
      const usagePercent = planned > 0 ? Math.round((spent.total / planned) * 1000) / 10 : 0;

      let alertStatus = 'ok';
      if (spent.total > planned) {
        alertStatus = 'exceeded';
        exceededCount += 1;
      } else if (usagePercent >= 80) {
        alertStatus = 'warning';
        warningCount += 1;
      }

      totalPlanned = roundMonetary(totalPlanned + planned);
      totalSpentBudgeted = roundMonetary(totalSpentBudgeted + spent.total);

      return {
        ...json,
        planned_amount: planned,
        spent_paid: spent.paid,
        spent_pending: spent.pending,
        spent_total: spent.total,
        movements_count: spent.count,
        remaining_amount: remaining,
        usage_percent: usagePercent,
        alert_status: alertStatus
      };
    });

    // Identifica categorias com gasto no mês mas sem teto definido
    const unbudgetedKeys = [];
    for (const key of spentByCategory.keys()) {
      if (key === null || !budgetedCategoryIds.has(key)) {
        unbudgetedKeys.push(key);
      }
    }

    const unbudgetedCatIds = unbudgetedKeys.filter((k) => k !== null);
    const unbudgetedCatMap = new Map();
    if (unbudgetedCatIds.length > 0) {
      const cats = await Category.findAll({
        where: { id: { [Op.in]: unbudgetedCatIds }, user_id: userId },
        attributes: ['id', 'name', 'color', 'status'],
        raw: true
      });
      for (const c of cats) {
        unbudgetedCatMap.set(Number(c.id), c);
      }
    }

    let totalUnbudgetedExpenses = 0;
    const unbudgetedCategories = unbudgetedKeys
      .map((key) => {
        const spent = spentByCategory.get(key);
        totalUnbudgetedExpenses = roundMonetary(totalUnbudgetedExpenses + spent.total);
        const cat = key !== null ? unbudgetedCatMap.get(key) : null;

        return {
          category_id: key,
          name: cat ? cat.name : 'Sem categoria',
          color: cat && cat.color ? cat.color : '#64748B',
          status: cat ? cat.status : 'active',
          spent_paid: spent.paid,
          spent_pending: spent.pending,
          spent_total: spent.total,
          movements_count: spent.count
        };
      })
      .sort((a, b) => b.spent_total - a.spent_total);

    const remainingBudget = roundMonetary(totalPlanned - totalSpentBudgeted);
    const usagePercent =
      totalPlanned > 0 ? Math.round((totalSpentBudgeted / totalPlanned) * 1000) / 10 : 0;

    // Enriquecer metas
    const enrichedGoals = goals.map(enrichGoal);
    let goalsActiveCount = 0;
    let goalsCompletedCount = 0;
    let goalsTargetTotal = 0;
    let goalsCurrentTotal = 0;

    for (const g of enrichedGoals) {
      if (g.status === 'active') {
        goalsActiveCount += 1;
        goalsTargetTotal = roundMonetary(goalsTargetTotal + g.target_amount);
        goalsCurrentTotal = roundMonetary(goalsCurrentTotal + g.current_amount);
      } else if (g.status === 'completed') {
        goalsCompletedCount += 1;
        goalsTargetTotal = roundMonetary(goalsTargetTotal + g.target_amount);
        goalsCurrentTotal = roundMonetary(goalsCurrentTotal + g.current_amount);
      }
    }

    const goalsProgressPercent =
      goalsTargetTotal > 0 ? Math.round((goalsCurrentTotal / goalsTargetTotal) * 1000) / 10 : 0;

    return {
      context,
      period: {
        year: targetYear,
        month: targetMonth,
        month_start: bounds.start,
        month_end: bounds.end
      },
      summary: {
        total_planned: totalPlanned,
        total_spent_budgeted: totalSpentBudgeted,
        total_spent_all_expenses: totalSpentAllExpenses,
        total_unbudgeted_expenses: totalUnbudgetedExpenses,
        remaining_budget: remainingBudget,
        usage_percent: usagePercent,
        exceeded_count: exceededCount,
        warning_count: warningCount,
        budgets_count: enrichedBudgets.length,
        goals_active_count: goalsActiveCount,
        goals_completed_count: goalsCompletedCount,
        goals_target_total: goalsTargetTotal,
        goals_current_total: goalsCurrentTotal,
        goals_progress_percent: goalsProgressPercent
      },
      budgets: enrichedBudgets,
      unbudgeted_categories: unbudgetedCategories,
      goals: enrichedGoals
    };
  }

  async createBudget(userId, payload) {
    await this.validateExpenseCategory(userId, payload.category_id, payload.context);

    const existing = await Budget.findOne({
      where: {
        user_id: userId,
        context: payload.context,
        category_id: payload.category_id,
        year: payload.year,
        month: payload.month
      }
    });

    if (existing) {
      throw new ServiceError(
        'Já existe um orçamento definido para esta categoria neste mês. Edite o valor existente.',
        409,
        'Budget already exists'
      );
    }

    const budget = await Budget.create({
      user_id: userId,
      context: payload.context,
      category_id: payload.category_id,
      year: payload.year,
      month: payload.month,
      planned_amount: roundMonetary(payload.planned_amount),
      notes: payload.notes ? payload.notes.trim() : null
    });

    const reloaded = await Budget.findByPk(budget.id, {
      include: [{ model: Category, as: 'category', attributes: ['id', 'name', 'color', 'type', 'status'] }]
    });

    return reloaded.toJSON();
  }

  async updateBudget(userId, budgetId, payload, context) {
    const where = { id: budgetId, user_id: userId };
    if (context) where.context = context;

    const budget = await Budget.findOne({ where });
    if (!budget) {
      throw new ServiceError('Orçamento não encontrado.', 404, 'Not found');
    }

    const updates = {};
    if (payload.planned_amount !== undefined) {
      updates.planned_amount = roundMonetary(payload.planned_amount);
    }
    if (payload.notes !== undefined) {
      updates.notes = payload.notes ? payload.notes.trim() : null;
    }

    await budget.update(updates);
    const reloaded = await Budget.findByPk(budget.id, {
      include: [{ model: Category, as: 'category', attributes: ['id', 'name', 'color', 'type', 'status'] }]
    });

    return reloaded.toJSON();
  }

  async deleteBudget(userId, budgetId, context) {
    const where = { id: budgetId, user_id: userId };
    if (context) where.context = context;

    const budget = await Budget.findOne({ where });
    if (!budget) {
      throw new ServiceError('Orçamento não encontrado.', 404, 'Not found');
    }

    await budget.destroy();
    return { deleted_id: budgetId };
  }

  async copyFromPreviousMonth(userId, { context, year, month }) {
    const prev = shiftYearMonth(year, month, -1);

    const [prevBudgets, existingTargetBudgets] = await Promise.all([
      Budget.findAll({
        where: {
          user_id: userId,
          context,
          year: prev.year,
          month: prev.month
        },
        include: [
          {
            model: Category,
            as: 'category',
            where: { status: 'active', type: 'expense' },
            required: true
          }
        ]
      }),
      Budget.findAll({
        where: {
          user_id: userId,
          context,
          year,
          month
        },
        attributes: ['category_id'],
        raw: true
      })
    ]);

    if (prevBudgets.length === 0) {
      throw new ServiceError(
        'Não há orçamentos cadastrados no mês anterior para copiar.',
        404,
        'No previous budgets'
      );
    }

    const existingCategoryIds = new Set(existingTargetBudgets.map((b) => Number(b.category_id)));
    const toCreate = [];
    let skippedCount = 0;

    for (const prevBudget of prevBudgets) {
      if (existingCategoryIds.has(Number(prevBudget.category_id))) {
        skippedCount += 1;
        continue;
      }

      toCreate.push({
        user_id: userId,
        context,
        category_id: prevBudget.category_id,
        year,
        month,
        planned_amount: roundMonetary(prevBudget.planned_amount),
        notes: prevBudget.notes || null
      });
    }

    if (toCreate.length > 0) {
      await Budget.bulkCreate(toCreate);
    }

    return {
      copied_count: toCreate.length,
      skipped_count: skippedCount,
      source_period: prev,
      target_period: { year, month }
    };
  }

  async createGoal(userId, payload) {
    const targetAmount = roundMonetary(payload.target_amount);
    const currentAmount =
      payload.current_amount !== undefined && payload.current_amount !== null
        ? roundMonetary(payload.current_amount)
        : 0;

    const status = currentAmount >= targetAmount ? 'completed' : 'active';

    const goal = await FinancialGoal.create({
      user_id: userId,
      context: payload.context,
      name: payload.name.trim(),
      description: payload.description ? payload.description.trim() : null,
      target_amount: targetAmount,
      current_amount: currentAmount,
      target_date: payload.target_date || null,
      color: payload.color ? payload.color.trim() : '#2E9658',
      status
    });

    return enrichGoal(goal);
  }

  async updateGoal(userId, goalId, payload, context) {
    const where = { id: goalId, user_id: userId };
    if (context) where.context = context;

    const goal = await FinancialGoal.findOne({ where });
    if (!goal) {
      throw new ServiceError('Meta financeira não encontrada.', 404, 'Not found');
    }

    const updates = {};
    if (payload.name !== undefined) updates.name = payload.name.trim();
    if (payload.description !== undefined) {
      updates.description = payload.description ? payload.description.trim() : null;
    }
    if (payload.target_amount !== undefined) {
      updates.target_amount = roundMonetary(payload.target_amount);
    }
    if (payload.current_amount !== undefined) {
      updates.current_amount = roundMonetary(payload.current_amount);
    }
    if (payload.target_date !== undefined) {
      updates.target_date = payload.target_date || null;
    }
    if (payload.color !== undefined) {
      updates.color = payload.color ? payload.color.trim() : '#2E9658';
    }
    if (payload.status !== undefined) {
      updates.status = payload.status;
    } else {
      const nextTarget =
        updates.target_amount !== undefined ? updates.target_amount : Number(goal.target_amount);
      const nextCurrent =
        updates.current_amount !== undefined ? updates.current_amount : Number(goal.current_amount);
      if (goal.status !== 'archived') {
        updates.status = nextCurrent >= nextTarget ? 'completed' : 'active';
      }
    }

    await goal.update(updates);
    await goal.reload();

    return enrichGoal(goal);
  }

  async contributeGoal(userId, goalId, amount, context) {
    const where = { id: goalId, user_id: userId };
    if (context) where.context = context;

    const goal = await FinancialGoal.findOne({ where });
    if (!goal) {
      throw new ServiceError('Meta financeira não encontrada.', 404, 'Not found');
    }

    if (goal.status === 'archived') {
      throw new ServiceError(
        'Não é possível movimentar uma meta arquivada. Reative-a antes.',
        400,
        'Goal archived'
      );
    }

    const delta = roundMonetary(amount);
    const nextCurrent = roundMonetary(Number(goal.current_amount) + delta);

    if (nextCurrent < 0) {
      throw new ServiceError(
        'O valor do resgate não pode exceder o total já acumulado nesta meta.',
        400,
        'Insufficient goal balance'
      );
    }

    const target = roundMonetary(goal.target_amount);
    const nextStatus = nextCurrent >= target ? 'completed' : 'active';

    await goal.update({
      current_amount: nextCurrent,
      status: nextStatus
    });
    await goal.reload();

    return enrichGoal(goal);
  }

  async deleteGoal(userId, goalId, context) {
    const where = { id: goalId, user_id: userId };
    if (context) where.context = context;

    const goal = await FinancialGoal.findOne({ where });
    if (!goal) {
      throw new ServiceError('Meta financeira não encontrada.', 404, 'Not found');
    }

    await goal.destroy();
    return { deleted_id: goalId };
  }

  async getForecast(userId, options = {}) {
    const now = new Date();
    const context = options.context || 'personal';
    const months = Math.min(12, Math.max(1, Number(options.months) || 6));

    const startYear = now.getFullYear();
    const startMonth = now.getMonth() + 1;

    const forecastMonths = [];
    for (let i = 0; i < months; i += 1) {
      const ref = shiftYearMonth(startYear, startMonth, i);
      const bounds = getMonthBounds(ref.year, ref.month);
      forecastMonths.push({
        year: ref.year,
        month: ref.month,
        ym: bounds.ym,
        start: bounds.start,
        end: bounds.end
      });
    }

    const windowStart = forecastMonths[0].start;
    const windowEnd = forecastMonths[forecastMonths.length - 1].end;

    const histStartRef = shiftYearMonth(startYear, startMonth, -2);
    const histStartBounds = getMonthBounds(histStartRef.year, histStartRef.month);
    const currentMonthEnd = forecastMonths[0].end;

    const baseScope = { user_id: userId, context };

    const [
      activeAccounts,
      paidByAccountRows,
      futurePendingMovements,
      overdueCarryoverRows,
      allPendingInstallments,
      recentExpenses,
      goals
    ] = await Promise.all([
      FinancialAccount.findAll({
        where: { ...baseScope, status: 'active' }
      }),
      FinancialMovement.findAll({
        where: { ...baseScope, status: 'paid' },
        attributes: [
          'financial_account_id',
          'type',
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['financial_account_id', 'type'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          status: 'pending',
          movement_date: { [Op.between]: [windowStart, windowEnd] }
        },
        attributes: [
          'id',
          'type',
          'description',
          'amount',
          'movement_date',
          'installment_group_id',
          'installment_number',
          'total_installments',
          'counterparty'
        ],
        order: [
          ['movement_date', 'ASC'],
          ['id', 'ASC']
        ],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          status: 'pending',
          movement_date: { [Op.lt]: windowStart }
        },
        attributes: [
          'type',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['type'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          status: 'pending',
          type: 'expense',
          installment_group_id: { [Op.ne]: null }
        },
        attributes: [
          'id',
          'description',
          'amount',
          'movement_date',
          'installment_group_id',
          'installment_number',
          'total_installments',
          'counterparty'
        ],
        order: [
          ['movement_date', 'ASC'],
          ['installment_number', 'ASC']
        ],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          type: 'expense',
          movement_date: { [Op.between]: [histStartBounds.start, currentMonthEnd] }
        },
        attributes: ['amount', 'movement_date'],
        raw: true
      }),
      FinancialGoal.findAll({
        where: { ...baseScope, status: { [Op.ne]: 'archived' } },
        order: [['created_at', 'DESC']]
      })
    ]);

    // 1. Saldo atual consolidado das contas ativas
    const paidDeltaByAccount = new Map();
    for (const row of paidByAccountRows) {
      const accId = Number(row.financial_account_id);
      const curr = paidDeltaByAccount.get(accId) || 0;
      const amt = Number(row.total || 0);
      paidDeltaByAccount.set(
        accId,
        roundMonetary(curr + (row.type === 'income' ? amt : -amt))
      );
    }

    let currentBalance = 0;
    for (const acc of activeAccounts) {
      const json = acc.toJSON();
      const hasBankBalance =
        json.origin === 'open_finance' &&
        json.bank_balance !== null &&
        json.bank_balance !== undefined;
      const accBalance = hasBankBalance
        ? roundMonetary(Number(json.bank_balance))
        : roundMonetary(Number(json.initial_balance || 0) + (paidDeltaByAccount.get(json.id) || 0));
      currentBalance = roundMonetary(currentBalance + accBalance);
    }

    // 2. Projeção mensal para os próximos N meses
    const monthlyMap = new Map();
    for (const m of forecastMonths) {
      monthlyMap.set(m.ym, {
        year: m.year,
        month: m.month,
        ym: m.ym,
        expected_income: 0,
        expected_expense: 0,
        installment_expense: 0,
        other_expense: 0,
        installment_count: 0,
        scheduled_count: 0,
        net_flow: 0,
        projected_ending_balance: 0
      });
    }

    for (const mov of futurePendingMovements) {
      const ym = String(mov.movement_date).slice(0, 7);
      const bucket = monthlyMap.get(ym);
      if (!bucket) continue;

      const amount = roundMonetary(mov.amount);
      bucket.scheduled_count += 1;

      if (mov.type === 'income') {
        bucket.expected_income = roundMonetary(bucket.expected_income + amount);
      } else if (mov.type === 'expense') {
        bucket.expected_expense = roundMonetary(bucket.expected_expense + amount);
        const isInstallment =
          Boolean(mov.installment_group_id) ||
          (mov.total_installments !== null &&
            mov.total_installments !== undefined &&
            Number(mov.total_installments) > 1);
        if (isInstallment) {
          bucket.installment_expense = roundMonetary(bucket.installment_expense + amount);
          bucket.installment_count += 1;
        } else {
          bucket.other_expense = roundMonetary(bucket.other_expense + amount);
        }
      }
    }

    let runningBalance = currentBalance;
    let totalExpectedIncome = 0;
    let totalExpectedExpense = 0;
    let totalInstallmentExpense = 0;
    let lowestProjectedBalance = currentBalance;
    let lowestBalanceYm = forecastMonths[0].ym;
    let negativeMonthsCount = 0;

    const monthlyForecast = forecastMonths.map((m, idx) => {
      const bucket = monthlyMap.get(m.ym);
      bucket.net_flow = roundMonetary(bucket.expected_income - bucket.expected_expense);
      runningBalance = roundMonetary(runningBalance + bucket.net_flow);
      bucket.projected_ending_balance = runningBalance;

      totalExpectedIncome = roundMonetary(totalExpectedIncome + bucket.expected_income);
      totalExpectedExpense = roundMonetary(totalExpectedExpense + bucket.expected_expense);
      totalInstallmentExpense = roundMonetary(
        totalInstallmentExpense + bucket.installment_expense
      );

      if (idx === 0 || runningBalance < lowestProjectedBalance) {
        lowestProjectedBalance = runningBalance;
        lowestBalanceYm = bucket.ym;
      }
      if (runningBalance < 0) {
        negativeMonthsCount += 1;
      }

      return bucket;
    });

    const netProjectedFlow = roundMonetary(totalExpectedIncome - totalExpectedExpense);

    // 3. Pendências atrasadas anteriores ao mês inicial
    let payableTotal = 0;
    let payableCount = 0;
    let receivableTotal = 0;
    let receivableCount = 0;

    for (const row of overdueCarryoverRows) {
      const total = roundMonetary(row.total);
      const count = Number(row.count || 0);
      if (row.type === 'expense') {
        payableTotal = roundMonetary(payableTotal + total);
        payableCount += count;
      } else if (row.type === 'income') {
        receivableTotal = roundMonetary(receivableTotal + total);
        receivableCount += count;
      }
    }

    // 4. Planos parcelados ativos em aberto
    const plansMap = new Map();
    for (const item of allPendingInstallments) {
      const groupId = item.installment_group_id;
      if (!groupId) continue;

      const amount = roundMonetary(item.amount);
      const dueDate = String(item.movement_date).slice(0, 10);
      const instNum = item.installment_number ? Number(item.installment_number) : null;
      const totalInst = item.total_installments ? Number(item.total_installments) : null;
      const cleanDesc = String(item.description || '').replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();

      const existing = plansMap.get(groupId);
      if (!existing) {
        plansMap.set(groupId, {
          installment_group_id: groupId,
          description: cleanDesc || item.description,
          counterparty: item.counterparty || null,
          remaining_installments: 1,
          total_installments: totalInst,
          next_installment_number: instNum,
          monthly_amount: amount,
          total_remaining_amount: amount,
          next_due_date: dueDate,
          last_due_date: dueDate
        });
      } else {
        existing.remaining_installments += 1;
        existing.total_remaining_amount = roundMonetary(
          existing.total_remaining_amount + amount
        );
        if (dueDate < existing.next_due_date) {
          existing.next_due_date = dueDate;
          existing.monthly_amount = amount;
          existing.next_installment_number = instNum;
        }
        if (dueDate > existing.last_due_date) {
          existing.last_due_date = dueDate;
        }
      }
    }

    const activeInstallmentPlans = Array.from(plansMap.values()).sort(
      (a, b) => b.total_remaining_amount - a.total_remaining_amount
    );

    // 5. Linha de base para Reserva de Emergência (média real dos últimos 3 meses)
    const expenseMonthsMap = new Map();
    let last3MonthsTotal = 0;

    for (const exp of recentExpenses) {
      const amount = roundMonetary(exp.amount);
      const ym = String(exp.movement_date).slice(0, 7);
      last3MonthsTotal = roundMonetary(last3MonthsTotal + amount);
      expenseMonthsMap.set(ym, roundMonetary((expenseMonthsMap.get(ym) || 0) + amount));
    }

    const monthsWithData = expenseMonthsMap.size;
    const avgMonthlyExpense =
      monthsWithData > 0 ? roundMonetary(last3MonthsTotal / monthsWithData) : 0;
    const currentMonthExpense = expenseMonthsMap.get(forecastMonths[0].ym) || 0;

    const reserveGoalMatch = goals.find((g) =>
      /reserva|emerg[êe]ncia|fundo de caixa/i.test(String(g.name || ''))
    );

    return {
      context,
      months,
      current_balance: currentBalance,
      summary: {
        total_expected_income: totalExpectedIncome,
        total_expected_expense: totalExpectedExpense,
        total_installment_expense: totalInstallmentExpense,
        net_projected_flow: netProjectedFlow,
        ending_projected_balance: runningBalance,
        lowest_projected_balance: lowestProjectedBalance,
        lowest_balance_ym: lowestBalanceYm,
        negative_months_count: negativeMonthsCount
      },
      overdue_carryover: {
        payable_total: payableTotal,
        payable_count: payableCount,
        receivable_total: receivableTotal,
        receivable_count: receivableCount
      },
      monthly_forecast: monthlyForecast,
      active_installment_plans: activeInstallmentPlans,
      emergency_reserve_baseline: {
        avg_monthly_expense: avgMonthlyExpense,
        current_month_expense: currentMonthExpense,
        last_3_months_total_expense: last3MonthsTotal,
        months_with_data: monthsWithData,
        recommended_months: 6,
        existing_reserve_goal: reserveGoalMatch ? enrichGoal(reserveGoalMatch) : null
      }
    };
  }
}

module.exports = {
  planningService: new PlanningService()
};

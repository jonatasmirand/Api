const { Op, fn, col, literal } = require('sequelize');
const {
  BankConnection,
  Category,
  FinancialAccount,
  FinancialMovement,
  sequelize
} = require('../models');

const roundMonetary = (value) => Math.round(Number(value || 0) * 100) / 100;

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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

class DashboardService {
  async getSummary(userId, options = {}) {
    const now = new Date();
    const context = options.context || 'personal';
    const targetYear = options.year || now.getFullYear();
    const targetMonth = options.month || now.getMonth() + 1;

    const currentBounds = getMonthBounds(targetYear, targetMonth);
    const prevRef = shiftYearMonth(targetYear, targetMonth, -1);
    const prevBounds = getMonthBounds(prevRef.year, prevRef.month);

    const historyMonths = [];
    for (let i = 5; i >= 0; i -= 1) {
      const ref = shiftYearMonth(targetYear, targetMonth, -i);
      const bounds = getMonthBounds(ref.year, ref.month);
      historyMonths.push({
        year: ref.year,
        month: ref.month,
        ym: bounds.ym
      });
    }
    const historyStart = `${historyMonths[0].ym}-01`;
    const todayIso = getTodayIsoDate();

    const baseScope = { user_id: userId, context };
    const ymExpr =
      sequelize.getDialect() === 'postgres'
        ? literal("TO_CHAR(movement_date, 'YYYY-MM')")
        : fn('SUBSTR', col('movement_date'), 1, 7);

    const [
      activeAccounts,
      paidByAccountRows,
      currentMonthRows,
      prevMonthRows,
      categoryExpenseRows,
      historyRows,
      overdueRows,
      upcomingBills,
      recentMovements
    ] = await Promise.all([
      FinancialAccount.findAll({
        where: { ...baseScope, status: 'active' },
        include: [
          {
            model: BankConnection,
            as: 'bankConnection',
            attributes: ['id', 'institution_name', 'status', 'last_synced_at']
          }
        ],
        order: [['created_at', 'DESC']]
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
          movement_date: { [Op.between]: [currentBounds.start, currentBounds.end] }
        },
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
        where: {
          ...baseScope,
          movement_date: { [Op.between]: [prevBounds.start, prevBounds.end] }
        },
        attributes: [
          'type',
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['type'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          type: 'expense',
          movement_date: { [Op.between]: [currentBounds.start, currentBounds.end] }
        },
        attributes: [
          'category_id',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['category_id'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          movement_date: { [Op.between]: [historyStart, currentBounds.end] }
        },
        attributes: [
          [ymExpr, 'ym'],
          'type',
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: [ymExpr, 'type'],
        raw: true
      }),
      FinancialMovement.findAll({
        where: {
          ...baseScope,
          status: 'pending',
          movement_date: { [Op.lt]: todayIso }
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
          status: 'pending'
        },
        include: MOVEMENT_INCLUDES,
        order: [
          ['movement_date', 'ASC'],
          ['id', 'ASC']
        ],
        limit: 6
      }),
      FinancialMovement.findAll({
        where: baseScope,
        include: MOVEMENT_INCLUDES,
        order: [
          ['movement_date', 'DESC'],
          ['id', 'DESC']
        ],
        limit: 6
      })
    ]);

    // 1. Calcular saldo atual real por conta ativa
    const paidDeltaByAccount = new Map();
    for (const row of paidByAccountRows) {
      const accId = Number(row.financial_account_id);
      const current = paidDeltaByAccount.get(accId) || 0;
      const amount = Number(row.total || 0);
      paidDeltaByAccount.set(
        accId,
        roundMonetary(current + (row.type === 'income' ? amount : -amount))
      );
    }

    let totalBalance = 0;
    let connectedAccountsCount = 0;
    let manualAccountsCount = 0;

    const accounts = activeAccounts.map((acc) => {
      const json = acc.toJSON();
      const isOpenFinanceWithBalance =
        json.origin === 'open_finance' && json.bank_balance !== null && json.bank_balance !== undefined;

      if (json.origin === 'open_finance') {
        connectedAccountsCount += 1;
      } else {
        manualAccountsCount += 1;
      }

      const initialBalance = Number(json.initial_balance || 0);
      const paidDelta = paidDeltaByAccount.get(json.id) || 0;
      const currentBalance = isOpenFinanceWithBalance
        ? roundMonetary(Number(json.bank_balance))
        : roundMonetary(initialBalance + paidDelta);

      totalBalance = roundMonetary(totalBalance + currentBalance);

      return {
        id: json.id,
        name: json.name,
        type: json.type,
        institution: json.institution,
        origin: json.origin,
        color: json.color,
        initial_balance: initialBalance,
        bank_balance: json.bank_balance !== null && json.bank_balance !== undefined ? Number(json.bank_balance) : null,
        current_balance: currentBalance,
        balance_synced_at: json.balance_synced_at || null
      };
    });

    // 2. Resumo do mês selecionado
    let monthIncomePaid = 0;
    let monthIncomePending = 0;
    let monthExpensePaid = 0;
    let monthExpensePending = 0;

    for (const row of currentMonthRows) {
      const total = roundMonetary(row.total);
      if (row.type === 'income') {
        if (row.status === 'paid') monthIncomePaid = roundMonetary(monthIncomePaid + total);
        else monthIncomePending = roundMonetary(monthIncomePending + total);
      } else if (row.type === 'expense') {
        if (row.status === 'paid') monthExpensePaid = roundMonetary(monthExpensePaid + total);
        else monthExpensePending = roundMonetary(monthExpensePending + total);
      }
    }

    const monthIncomeTotal = roundMonetary(monthIncomePaid + monthIncomePending);
    const monthExpenseTotal = roundMonetary(monthExpensePaid + monthExpensePending);
    const monthNet = roundMonetary(monthIncomeTotal - monthExpenseTotal);
    const monthPaidNet = roundMonetary(monthIncomePaid - monthExpensePaid);

    // 3. Resumo do mês anterior
    let prevMonthIncomeTotal = 0;
    let prevMonthExpenseTotal = 0;
    for (const row of prevMonthRows) {
      const total = roundMonetary(row.total);
      if (row.type === 'income') prevMonthIncomeTotal = roundMonetary(prevMonthIncomeTotal + total);
      else if (row.type === 'expense') prevMonthExpenseTotal = roundMonetary(prevMonthExpenseTotal + total);
    }
    const prevMonthNet = roundMonetary(prevMonthIncomeTotal - prevMonthExpenseTotal);

    // 4. Vencidos em aberto
    let overduePayableTotal = 0;
    let overduePayableCount = 0;
    let overdueReceivableTotal = 0;
    let overdueReceivableCount = 0;

    for (const row of overdueRows) {
      const total = roundMonetary(row.total);
      const count = Number(row.count || 0);
      if (row.type === 'expense') {
        overduePayableTotal = roundMonetary(overduePayableTotal + total);
        overduePayableCount += count;
      } else if (row.type === 'income') {
        overdueReceivableTotal = roundMonetary(overdueReceivableTotal + total);
        overdueReceivableCount += count;
      }
    }

    // 5. Despesas por categoria no mês selecionado
    const categoryIds = categoryExpenseRows
      .map((r) => r.category_id)
      .filter((id) => id !== null && id !== undefined)
      .map((id) => Number(id));

    const categoriesMap = new Map();
    if (categoryIds.length > 0) {
      const categories = await Category.findAll({
        where: { id: { [Op.in]: categoryIds }, user_id: userId },
        attributes: ['id', 'name', 'color'],
        raw: true
      });
      for (const cat of categories) {
        categoriesMap.set(Number(cat.id), cat);
      }
    }

    const expensesByCategory = categoryExpenseRows
      .map((row) => {
        const catId = row.category_id !== null && row.category_id !== undefined ? Number(row.category_id) : null;
        const cat = catId ? categoriesMap.get(catId) : null;
        const total = roundMonetary(row.total);
        const percentage =
          monthExpenseTotal > 0 ? Math.round((total / monthExpenseTotal) * 1000) / 10 : 0;

        return {
          category_id: catId,
          name: cat ? cat.name : 'Sem categoria',
          color: cat && cat.color ? cat.color : '#64748B',
          total,
          count: Number(row.count || 0),
          percentage
        };
      })
      .sort((a, b) => b.total - a.total);

    // 6. Série mensal (últimos 6 meses)
    const historyMap = new Map();
    for (const item of historyMonths) {
      historyMap.set(item.ym, {
        year: item.year,
        month: item.month,
        ym: item.ym,
        income: 0,
        expense: 0,
        net: 0
      });
    }

    for (const row of historyRows) {
      const bucket = historyMap.get(row.ym);
      if (!bucket) continue;
      const total = roundMonetary(row.total);
      if (row.type === 'income') {
        bucket.income = roundMonetary(bucket.income + total);
      } else if (row.type === 'expense') {
        bucket.expense = roundMonetary(bucket.expense + total);
      }
      bucket.net = roundMonetary(bucket.income - bucket.expense);
    }

    const monthlySeries = historyMonths.map((item) => historyMap.get(item.ym));

    return {
      context,
      period: {
        year: targetYear,
        month: targetMonth,
        month_start: currentBounds.start,
        month_end: currentBounds.end,
        today: todayIso
      },
      kpis: {
        total_balance: totalBalance,
        active_accounts_count: accounts.length,
        connected_accounts_count: connectedAccountsCount,
        manual_accounts_count: manualAccountsCount,
        month_income_total: monthIncomeTotal,
        month_income_paid: monthIncomePaid,
        month_income_pending: monthIncomePending,
        month_expense_total: monthExpenseTotal,
        month_expense_paid: monthExpensePaid,
        month_expense_pending: monthExpensePending,
        month_net: monthNet,
        month_paid_net: monthPaidNet,
        prev_month_income_total: prevMonthIncomeTotal,
        prev_month_expense_total: prevMonthExpenseTotal,
        prev_month_net: prevMonthNet,
        overdue_payable_total: overduePayableTotal,
        overdue_payable_count: overduePayableCount,
        overdue_receivable_total: overdueReceivableTotal,
        overdue_receivable_count: overdueReceivableCount
      },
      accounts,
      monthly_series: monthlySeries,
      expenses_by_category: expensesByCategory,
      upcoming_bills: upcomingBills.map((m) => m.toJSON()),
      recent_movements: recentMovements.map((m) => m.toJSON())
    };
  }
}

module.exports = {
  dashboardService: new DashboardService()
};

const { Op, fn, col } = require('sequelize');
const { Category, FinancialAccount, FinancialMovement } = require('../models');
const { ServiceError } = require('./financialAccountService');

const roundMonetary = (value) => Math.round(Number(value || 0) * 100) / 100;

function getDefaultPeriod() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  return {
    dateFrom: `${ym}-01`,
    dateTo: `${ym}-${String(lastDay).padStart(2, '0')}`
  };
}

function buildMonthBuckets(dateFrom, dateTo) {
  const [y1, m1] = dateFrom.split('-').map((n) => parseInt(n, 10));
  const [y2, m2] = dateTo.split('-').map((n) => parseInt(n, 10));

  const startTotal = y1 * 12 + (m1 - 1);
  const endTotal = y2 * 12 + (m2 - 1);
  const buckets = [];

  // Limita a 36 meses para evitar séries excessivamente longas
  const cappedEnd = Math.min(endTotal, startTotal + 35);
  for (let t = startTotal; t <= cappedEnd; t += 1) {
    const year = Math.floor(t / 12);
    const month = (t % 12) + 1;
    const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    buckets.push({
      ym,
      year,
      month,
      income: 0,
      expense: 0,
      net: 0,
      cumulative_net: 0
    });
  }

  return buckets;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/\r?\n/g, ' ');
  if (str.includes(';') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateBr(isoDate) {
  if (!isoDate) return '';
  const str = typeof isoDate === 'string' ? isoDate.slice(0, 10) : new Date(isoDate).toISOString().slice(0, 10);
  const [y, m, d] = str.split('-');
  if (!y || !m || !d) return str;
  return `${d}/${m}/${y}`;
}

function formatNumberPtBr(value) {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

class ReportService {
  normalizeFilters(options = {}) {
    const defaults = getDefaultPeriod();
    const context = options.context || 'personal';
    const dateFrom = options.dateFrom || defaults.dateFrom;
    const dateTo = options.dateTo || defaults.dateTo;
    const status = options.status || 'all';
    const financialAccountId = options.financialAccountId
      ? Number(options.financialAccountId)
      : null;

    if (dateFrom > dateTo) {
      throw new ServiceError(
        'A data inicial não pode ser posterior à data final.',
        400,
        'Invalid date range'
      );
    }

    return {
      context,
      dateFrom,
      dateTo,
      status,
      financialAccountId
    };
  }

  buildMovementWhere(userId, filters) {
    const where = {
      user_id: userId,
      context: filters.context,
      movement_date: {
        [Op.between]: [filters.dateFrom, filters.dateTo]
      }
    };

    if (filters.financialAccountId) {
      where.financial_account_id = filters.financialAccountId;
    }

    if (filters.status === 'paid' || filters.status === 'pending') {
      where.status = filters.status;
    }

    return where;
  }

  async getOverview(userId, options = {}) {
    const filters = this.normalizeFilters(options);
    const movementWhere = this.buildMovementWhere(userId, filters);

    const [movements, activeAccounts, paidByAccountRows] = await Promise.all([
      FinancialMovement.findAll({
        where: movementWhere,
        include: [
          {
            model: Category,
            as: 'category',
            attributes: ['id', 'name', 'color', 'type']
          },
          {
            model: FinancialAccount,
            as: 'account',
            attributes: ['id', 'name', 'type', 'institution', 'origin', 'color', 'status']
          }
        ],
        order: [
          ['movement_date', 'DESC'],
          ['id', 'DESC']
        ]
      }),
      FinancialAccount.findAll({
        where: {
          user_id: userId,
          context: filters.context,
          status: 'active'
        },
        order: [['name', 'ASC']]
      }),
      FinancialMovement.findAll({
        where: {
          user_id: userId,
          context: filters.context,
          status: 'paid'
        },
        attributes: [
          'financial_account_id',
          'type',
          [fn('COALESCE', fn('SUM', col('amount')), 0), 'total']
        ],
        group: ['financial_account_id', 'type'],
        raw: true
      })
    ]);

    // 1. Saldo atual consolidado das contas ativas (patrimônio)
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

    let currentPatrimony = 0;
    const accountCurrentBalanceMap = new Map();
    const accountSummaryMap = new Map();

    for (const acc of activeAccounts) {
      const json = acc.toJSON();
      const hasBankBalance =
        json.origin === 'open_finance' &&
        json.bank_balance !== null &&
        json.bank_balance !== undefined;
      const currentBalance = hasBankBalance
        ? roundMonetary(json.bank_balance)
        : roundMonetary(Number(json.initial_balance || 0) + (paidDeltaByAccount.get(json.id) || 0));

      currentPatrimony = roundMonetary(currentPatrimony + currentBalance);
      accountCurrentBalanceMap.set(json.id, currentBalance);

      if (!filters.financialAccountId || filters.financialAccountId === json.id) {
        accountSummaryMap.set(json.id, {
          financial_account_id: json.id,
          name: json.name,
          type: json.type,
          institution: json.institution || null,
          origin: json.origin,
          color: json.color || '#2E9658',
          current_balance: currentBalance,
          income: 0,
          expense: 0,
          net: 0,
          count: 0
        });
      }
    }

    // 2. Agregações do período (KPIs, mensal, categorias, contas, maiores despesas)
    let paidIncome = 0;
    let pendingIncome = 0;
    let paidExpense = 0;
    let pendingExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    const monthlyBuckets = buildMonthBuckets(filters.dateFrom, filters.dateTo);
    const monthlyMap = new Map(monthlyBuckets.map((b) => [b.ym, b]));

    const expenseCatMap = new Map();
    const incomeCatMap = new Map();
    const expenseMovements = [];

    for (const mov of movements) {
      const json = mov.toJSON();
      const amount = roundMonetary(json.amount);
      const isIncome = json.type === 'income';
      const isPaid = json.status === 'paid';
      const ym = String(json.movement_date).slice(0, 7);

      if (isIncome) {
        incomeCount += 1;
        if (isPaid) paidIncome = roundMonetary(paidIncome + amount);
        else pendingIncome = roundMonetary(pendingIncome + amount);
      } else {
        expenseCount += 1;
        if (isPaid) paidExpense = roundMonetary(paidExpense + amount);
        else pendingExpense = roundMonetary(pendingExpense + amount);
        expenseMovements.push(json);
      }

      // Série mensal
      const bucket = monthlyMap.get(ym);
      if (bucket) {
        if (isIncome) bucket.income = roundMonetary(bucket.income + amount);
        else bucket.expense = roundMonetary(bucket.expense + amount);
        bucket.net = roundMonetary(bucket.income - bucket.expense);
      }

      // Quebra por categoria
      const targetCatMap = isIncome ? incomeCatMap : expenseCatMap;
      const catKey = json.category_id ?? 'uncategorized';
      const existingCat = targetCatMap.get(catKey) || {
        category_id: json.category_id ?? null,
        name: json.category ? json.category.name : 'Sem categoria',
        color: json.category && json.category.color ? json.category.color : '#64748B',
        total: 0,
        paid: 0,
        pending: 0,
        count: 0,
        percentage: 0
      };
      existingCat.total = roundMonetary(existingCat.total + amount);
      if (isPaid) existingCat.paid = roundMonetary(existingCat.paid + amount);
      else existingCat.pending = roundMonetary(existingCat.pending + amount);
      existingCat.count += 1;
      targetCatMap.set(catKey, existingCat);

      // Quebra por conta
      const accId = json.financial_account_id;
      let accEntry = accountSummaryMap.get(accId);
      if (!accEntry && json.account) {
        accEntry = {
          financial_account_id: accId,
          name: json.account.name,
          type: json.account.type,
          institution: json.account.institution || null,
          origin: json.account.origin,
          color: json.account.color || '#64748B',
          current_balance: accountCurrentBalanceMap.get(accId) || 0,
          income: 0,
          expense: 0,
          net: 0,
          count: 0
        };
        accountSummaryMap.set(accId, accEntry);
      }
      if (accEntry) {
        if (isIncome) accEntry.income = roundMonetary(accEntry.income + amount);
        else accEntry.expense = roundMonetary(accEntry.expense + amount);
        accEntry.net = roundMonetary(accEntry.income - accEntry.expense);
        accEntry.count += 1;
      }
    }

    // Saldo acumulado na série mensal
    let runningNet = 0;
    for (const bucket of monthlyBuckets) {
      runningNet = roundMonetary(runningNet + bucket.net);
      bucket.cumulative_net = runningNet;
    }

    const totalIncome = roundMonetary(paidIncome + pendingIncome);
    const totalExpense = roundMonetary(paidExpense + pendingExpense);
    const netResult = roundMonetary(totalIncome - totalExpense);
    const savingsRate =
      totalIncome > 0 ? Math.round((netResult / totalIncome) * 1000) / 10 : 0;

    const monthsCount = Math.max(1, monthlyBuckets.length);
    const avgMonthlyIncome = roundMonetary(totalIncome / monthsCount);
    const avgMonthlyExpense = roundMonetary(totalExpense / monthsCount);

    const expensesByCategory = Array.from(expenseCatMap.values())
      .map((item) => ({
        ...item,
        percentage:
          totalExpense > 0 ? Math.round((item.total / totalExpense) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.total - a.total);

    const incomesByCategory = Array.from(incomeCatMap.values())
      .map((item) => ({
        ...item,
        percentage:
          totalIncome > 0 ? Math.round((item.total / totalIncome) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.total - a.total);

    const byAccount = Array.from(accountSummaryMap.values()).sort(
      (a, b) => Math.abs(b.income + b.expense) - Math.abs(a.income + a.expense)
    );

    const topExpenses = expenseMovements
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 10);

    return {
      filters: {
        context: filters.context,
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
        financial_account_id: filters.financialAccountId,
        status: filters.status
      },
      kpis: {
        total_income: totalIncome,
        paid_income: paidIncome,
        pending_income: pendingIncome,
        total_expense: totalExpense,
        paid_expense: paidExpense,
        pending_expense: pendingExpense,
        net_result: netResult,
        savings_rate: savingsRate,
        movements_count: incomeCount + expenseCount,
        income_count: incomeCount,
        expense_count: expenseCount,
        avg_monthly_income: avgMonthlyIncome,
        avg_monthly_expense: avgMonthlyExpense,
        current_patrimony: currentPatrimony
      },
      cashflow_monthly: monthlyBuckets,
      by_category: {
        expenses: expensesByCategory,
        incomes: incomesByCategory
      },
      by_account: byAccount,
      top_expenses: topExpenses
    };
  }

  async exportCsv(userId, options = {}) {
    const filters = this.normalizeFilters(options);
    const movementWhere = this.buildMovementWhere(userId, filters);

    const movements = await FinancialMovement.findAll({
      where: movementWhere,
      include: [
        { model: Category, as: 'category', attributes: ['id', 'name'] },
        { model: FinancialAccount, as: 'account', attributes: ['id', 'name'] }
      ],
      order: [
        ['movement_date', 'ASC'],
        ['id', 'ASC']
      ]
    });

    const headers = [
      'Data',
      'Tipo',
      'Descrição',
      'Fornecedor/Cliente',
      'Categoria',
      'Conta',
      'Parcela',
      'Status',
      'Data Pagamento',
      'Valor (R$)',
      'Observações'
    ];

    const lines = [headers.map(escapeCsvCell).join(';')];

    for (const mov of movements) {
      const json = mov.toJSON();
      const isIncome = json.type === 'income';
      const signedAmount = isIncome ? Number(json.amount) : -Number(json.amount);
      const installmentLabel =
        json.installment_number && json.total_installments
          ? `${json.installment_number}/${json.total_installments}`
          : '';

      const row = [
        formatDateBr(json.movement_date),
        isIncome ? 'Receita' : 'Despesa',
        json.description,
        json.counterparty || '',
        json.category ? json.category.name : 'Sem categoria',
        json.account ? json.account.name : '',
        installmentLabel,
        json.status === 'paid' ? (isIncome ? 'Recebido' : 'Pago') : 'Pendente',
        json.paid_at ? formatDateBr(json.paid_at) : '',
        formatNumberPtBr(signedAmount),
        json.notes || ''
      ];

      lines.push(row.map(escapeCsvCell).join(';'));
    }

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const filename = `relatorio-fingestao-${filters.context}-${filters.dateFrom}-a-${filters.dateTo}.csv`;

    return {
      filename,
      csvContent,
      rowCount: movements.length
    };
  }
}

module.exports = {
  reportService: new ReportService()
};

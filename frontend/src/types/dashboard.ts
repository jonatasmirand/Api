import { FinancialAccountContext, FinancialAccountOrigin, FinancialAccountType } from './financialAccount';
import { FinancialMovement } from './financialMovement';

export interface DashboardPeriod {
  year: number;
  month: number;
  month_start: string;
  month_end: string;
  today: string;
}

export interface DashboardKpis {
  total_balance: number;
  active_accounts_count: number;
  connected_accounts_count: number;
  manual_accounts_count: number;
  month_income_total: number;
  month_income_paid: number;
  month_income_pending: number;
  month_expense_total: number;
  month_expense_paid: number;
  month_expense_pending: number;
  month_net: number;
  month_paid_net: number;
  prev_month_income_total: number;
  prev_month_expense_total: number;
  prev_month_net: number;
  overdue_payable_total: number;
  overdue_payable_count: number;
  overdue_receivable_total: number;
  overdue_receivable_count: number;
}

export interface DashboardAccountItem {
  id: number;
  name: string;
  type: FinancialAccountType;
  institution?: string | null;
  origin: FinancialAccountOrigin;
  color?: string | null;
  initial_balance: number;
  bank_balance?: number | null;
  current_balance: number;
  balance_synced_at?: string | null;
}

export interface DashboardMonthlyPoint {
  year: number;
  month: number;
  ym: string;
  income: number;
  expense: number;
  net: number;
}

export interface DashboardCategoryBreakdown {
  category_id: number | null;
  name: string;
  color: string;
  total: number;
  count: number;
  percentage: number;
}

export interface DashboardSummaryData {
  context: FinancialAccountContext;
  period: DashboardPeriod;
  kpis: DashboardKpis;
  accounts: DashboardAccountItem[];
  monthly_series: DashboardMonthlyPoint[];
  expenses_by_category: DashboardCategoryBreakdown[];
  upcoming_bills: FinancialMovement[];
  recent_movements: FinancialMovement[];
}

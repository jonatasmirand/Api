import { FinancialAccountContext, FinancialAccountOrigin, FinancialAccountType } from './financialAccount';
import { FinancialMovement } from './financialMovement';

export type ReportStatusFilter = 'all' | 'paid' | 'pending';

export interface ReportFilters {
  context: FinancialAccountContext;
  date_from: string;
  date_to: string;
  financial_account_id: number | null;
  status: ReportStatusFilter;
}

export interface ReportKpis {
  total_income: number;
  paid_income: number;
  pending_income: number;
  total_expense: number;
  paid_expense: number;
  pending_expense: number;
  net_result: number;
  savings_rate: number;
  movements_count: number;
  income_count: number;
  expense_count: number;
  avg_monthly_income: number;
  avg_monthly_expense: number;
  current_patrimony: number;
}

export interface ReportCashflowPoint {
  ym: string;
  year: number;
  month: number;
  income: number;
  expense: number;
  net: number;
  cumulative_net: number;
}

export interface ReportCategoryItem {
  category_id: number | null;
  name: string;
  color: string;
  total: number;
  paid: number;
  pending: number;
  count: number;
  percentage: number;
}

export interface ReportAccountSummary {
  financial_account_id: number;
  name: string;
  type: FinancialAccountType;
  institution?: string | null;
  origin: FinancialAccountOrigin;
  color: string;
  current_balance: number;
  income: number;
  expense: number;
  net: number;
  count: number;
}

export interface ReportOverviewData {
  filters: ReportFilters;
  kpis: ReportKpis;
  cashflow_monthly: ReportCashflowPoint[];
  by_category: {
    expenses: ReportCategoryItem[];
    incomes: ReportCategoryItem[];
  };
  by_account: ReportAccountSummary[];
  top_expenses: FinancialMovement[];
}

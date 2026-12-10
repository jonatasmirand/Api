import { FinancialAccountContext } from './financialAccount';

export type BudgetAlertStatus = 'ok' | 'warning' | 'exceeded';
export type FinancialGoalStatus = 'active' | 'completed' | 'archived';

export interface PlanningPeriod {
  year: number;
  month: number;
  month_start: string;
  month_end: string;
}

export interface PlanningSummary {
  total_planned: number;
  total_spent_budgeted: number;
  total_spent_all_expenses: number;
  total_unbudgeted_expenses: number;
  remaining_budget: number;
  usage_percent: number;
  exceeded_count: number;
  warning_count: number;
  budgets_count: number;
  goals_active_count: number;
  goals_completed_count: number;
  goals_target_total: number;
  goals_current_total: number;
  goals_progress_percent: number;
}

export interface BudgetCategoryRef {
  id: number;
  name: string;
  color?: string | null;
  type: 'income' | 'expense';
  status: 'active' | 'archived';
}

export interface BudgetItem {
  id: number;
  user_id: number;
  context: FinancialAccountContext;
  category_id: number;
  year: number;
  month: number;
  planned_amount: number;
  notes?: string | null;
  category?: BudgetCategoryRef | null;
  spent_paid: number;
  spent_pending: number;
  spent_total: number;
  movements_count: number;
  remaining_amount: number;
  usage_percent: number;
  alert_status: BudgetAlertStatus;
  created_at: string;
  updated_at: string;
}

export interface UnbudgetedCategoryItem {
  category_id: number | null;
  name: string;
  color: string;
  status: 'active' | 'archived';
  spent_paid: number;
  spent_pending: number;
  spent_total: number;
  movements_count: number;
}

export interface FinancialGoalItem {
  id: number;
  user_id: number;
  context: FinancialAccountContext;
  name: string;
  description?: string | null;
  target_amount: number;
  current_amount: number;
  remaining_amount: number;
  progress_percent: number;
  target_date?: string | null;
  months_remaining?: number | null;
  suggested_monthly_contribution?: number | null;
  color?: string | null;
  status: FinancialGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface PlanningOverviewData {
  context: FinancialAccountContext;
  period: PlanningPeriod;
  summary: PlanningSummary;
  budgets: BudgetItem[];
  unbudgeted_categories: UnbudgetedCategoryItem[];
  goals: FinancialGoalItem[];
}

export interface CreateBudgetPayload {
  context: FinancialAccountContext;
  category_id: number;
  year: number;
  month: number;
  planned_amount: number;
  notes?: string | null;
}

export interface UpdateBudgetPayload {
  planned_amount?: number;
  notes?: string | null;
}

export interface CreateGoalPayload {
  context: FinancialAccountContext;
  name: string;
  description?: string | null;
  target_amount: number;
  current_amount?: number;
  target_date?: string | null;
  color?: string | null;
}

export interface UpdateGoalPayload {
  name?: string;
  description?: string | null;
  target_amount?: number;
  current_amount?: number;
  target_date?: string | null;
  color?: string | null;
  status?: FinancialGoalStatus;
}

export interface PlanningForecastSummary {
  total_expected_income: number;
  total_expected_expense: number;
  total_installment_expense: number;
  net_projected_flow: number;
  ending_projected_balance: number;
  lowest_projected_balance: number;
  lowest_balance_ym: string;
  negative_months_count: number;
}

export interface PlanningOverdueCarryover {
  payable_total: number;
  payable_count: number;
  receivable_total: number;
  receivable_count: number;
}

export interface PlanningForecastMonthPoint {
  year: number;
  month: number;
  ym: string;
  expected_income: number;
  expected_expense: number;
  installment_expense: number;
  other_expense: number;
  installment_count: number;
  scheduled_count: number;
  net_flow: number;
  projected_ending_balance: number;
}

export interface ActiveInstallmentPlanItem {
  installment_group_id: string;
  description: string;
  counterparty?: string | null;
  remaining_installments: number;
  total_installments?: number | null;
  next_installment_number?: number | null;
  monthly_amount: number;
  total_remaining_amount: number;
  next_due_date: string;
  last_due_date: string;
}

export interface EmergencyReserveBaseline {
  avg_monthly_expense: number;
  current_month_expense: number;
  last_3_months_total_expense: number;
  months_with_data: number;
  recommended_months: number;
  existing_reserve_goal: FinancialGoalItem | null;
}

export interface PlanningForecastData {
  context: FinancialAccountContext;
  months: number;
  current_balance: number;
  summary: PlanningForecastSummary;
  overdue_carryover: PlanningOverdueCarryover;
  monthly_forecast: PlanningForecastMonthPoint[];
  active_installment_plans: ActiveInstallmentPlanItem[];
  emergency_reserve_baseline: EmergencyReserveBaseline;
}

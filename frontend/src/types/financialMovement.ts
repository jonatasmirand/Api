import { FinancialAccountContext, FinancialAccountOrigin } from './financialAccount';
import { CategoryType } from './category';

export type MovementType = CategoryType;
export type MovementStatus = 'paid' | 'pending' | 'canceled';
export type MovementDueFilter = 'overdue' | 'due_today' | 'upcoming' | 'paid';
export type MovementSort = 'date_desc' | 'due_asc';
export type InstallmentValueMode = 'per_installment' | 'total';
export type MovementDeleteScope = 'single' | 'upcoming' | 'all';

export interface MovementAccountRef {
  id: number;
  name: string;
  type: string;
  institution?: string | null;
  color?: string | null;
  origin: FinancialAccountOrigin;
  status: string;
}

export interface MovementCategoryRef {
  id: number;
  name: string;
  type: CategoryType;
  color?: string | null;
  status: string;
}

export interface FinancialMovement {
  id: number;
  user_id: number;
  financial_account_id: number;
  category_id?: number | null;
  context: FinancialAccountContext;
  type: MovementType;
  origin: FinancialAccountOrigin;
  description: string;
  amount: number;
  movement_date: string;
  status: MovementStatus;
  notes?: string | null;
  counterparty?: string | null;
  paid_at?: string | null;
  installment_group_id?: string | null;
  installment_number?: number | null;
  total_installments?: number | null;
  account?: MovementAccountRef | null;
  category?: MovementCategoryRef | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFinancialMovementPayload {
  financial_account_id: number;
  category_id?: number | null;
  context: FinancialAccountContext;
  type: MovementType;
  description: string;
  amount: number;
  movement_date: string;
  status?: 'paid' | 'pending';
  notes?: string | null;
  counterparty?: string | null;
  total_installments?: number;
  installment_value_mode?: InstallmentValueMode;
}

export interface CreateFinancialMovementResult {
  movement: FinancialMovement;
  movements?: FinancialMovement[];
  installment_group_id?: string;
  total_installments?: number;
}

export interface UpdateFinancialMovementPayload {
  financial_account_id?: number;
  category_id?: number | null;
  type?: MovementType;
  description?: string;
  amount?: number;
  movement_date?: string;
  status?: MovementStatus;
  notes?: string | null;
  counterparty?: string | null;
}

export interface FinancialMovementsSummary {
  total_income: number;
  total_expense: number;
  net_balance: number;
  pending_income: number;
  pending_expense: number;
  pending_income_count?: number;
  pending_expense_count?: number;
  overdue_payable_total?: number;
  overdue_payable_count?: number;
  overdue_receivable_total?: number;
  overdue_receivable_count?: number;
  count: number;
}

export interface FinancialMovementsListResponse {
  success: boolean;
  data: FinancialMovement[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
  summary: FinancialMovementsSummary;
}

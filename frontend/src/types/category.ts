import { FinancialAccountContext } from './financialAccount';

export type CategoryType = 'income' | 'expense';
export type CategoryStatus = 'active' | 'archived';

export interface Category {
  id: number;
  user_id: number;
  context: FinancialAccountContext;
  name: string;
  type: CategoryType;
  color?: string | null;
  description?: string | null;
  status: CategoryStatus;
  created_at: string;
  updated_at: string;
}

export interface CreateCategoryPayload {
  name: string;
  type: CategoryType;
  context: FinancialAccountContext;
  color?: string | null;
  description?: string | null;
}

export interface UpdateCategoryPayload {
  name?: string;
  type?: CategoryType;
  color?: string | null;
  description?: string | null;
}

export interface CategoriesSummary {
  active_count: number;
  archived_count: number;
  income_count: number;
  expense_count: number;
  total_count: number;
}

export interface CategoriesListResponse {
  success: boolean;
  data: Category[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
  summary: CategoriesSummary;
}

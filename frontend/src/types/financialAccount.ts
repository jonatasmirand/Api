export type FinancialAccountType =
  | 'checking'
  | 'savings'
  | 'digital_wallet'
  | 'cash'
  | 'investment'
  | 'other';

export type FinancialAccountContext = 'personal' | 'business';

export type FinancialAccountStatus = 'active' | 'archived';

export type FinancialAccountOrigin = 'manual' | 'open_finance';

export type FinancialAccountProvider = 'pluggy';

export interface FinancialAccountConnectionRef {
  id: number;
  id_code: string;
  institution_name: string;
  institution_logo_url?: string | null;
  status: string;
  last_synced_at?: string | null;
}

export interface FinancialAccount {
  id: number;
  user_id: number;
  name: string;
  type: FinancialAccountType;
  context: FinancialAccountContext;
  institution?: string | null;
  initial_balance: number;
  color?: string | null;
  description?: string | null;
  status: FinancialAccountStatus;
  origin: FinancialAccountOrigin;
  provider?: FinancialAccountProvider | null;
  bank_connection_id?: number | null;
  external_account_id?: string | null;
  external_account_number?: string | null;
  currency_code?: string;
  bank_balance?: number | null;
  balance_synced_at?: string | null;
  bankConnection?: FinancialAccountConnectionRef | null;
  created_at: string;
  updated_at: string;
}

export interface CreateFinancialAccountPayload {
  name: string;
  type: FinancialAccountType;
  context: FinancialAccountContext;
  institution?: string | null;
  initial_balance: number;
  color?: string | null;
  description?: string | null;
}

export interface UpdateFinancialAccountPayload {
  name?: string;
  type?: FinancialAccountType;
  institution?: string | null;
  initial_balance?: number;
  color?: string | null;
  description?: string | null;
}

export interface FinancialAccountsSummary {
  total_initial_balance: number;
  total_balance?: number;
  active_count: number;
  archived_count: number;
  manual_count?: number;
  connected_count?: number;
  total_count: number;
}

export interface FinancialAccountsPagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface FinancialAccountsListResponse {
  success: boolean;
  data: FinancialAccount[];
  pagination: FinancialAccountsPagination;
  summary: FinancialAccountsSummary;
}

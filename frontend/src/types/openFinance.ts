import { FinancialAccount, FinancialAccountContext, FinancialAccountProvider } from './financialAccount';

export type BankConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'syncing'
  | 'action_required'
  | 'reconnection_required'
  | 'consent_revoked'
  | 'error_temporary'
  | 'disconnected';

export interface BankConnectionAccountSummary {
  id: number;
  name: string;
  type: string;
  status: string;
  bank_balance?: number | null;
  balance_synced_at?: string | null;
}

export interface BankConnection {
  id: number;
  id_code: string;
  user_id: number;
  context: FinancialAccountContext;
  provider: FinancialAccountProvider;
  external_item_id: string;
  institution_id?: string | null;
  institution_name: string;
  institution_logo_url?: string | null;
  status: BankConnectionStatus;
  provider_status?: string | null;
  execution_status?: string | null;
  consent_expires_at?: string | null;
  last_synced_at?: string | null;
  last_manual_sync_at?: string | null;
  last_error_code?: string | null;
  last_error_message?: string | null;
  auto_sync_enabled: boolean;
  disconnected_at?: string | null;
  accounts?: BankConnectionAccountSummary[];
  accounts_count?: number;
  active_accounts_count?: number;
  created_at: string;
  updated_at: string;
}

export interface BankSyncLog {
  id: number;
  bank_connection_id: number;
  user_id: number;
  trigger_type: 'initial' | 'webhook' | 'manual' | 'scheduled';
  status: 'running' | 'success' | 'partial_success' | 'failed';
  accounts_synced: number;
  transactions_created: number;
  transactions_updated: number;
  transactions_deleted: number;
  error_code?: string | null;
  error_message?: string | null;
  started_at: string;
  finished_at?: string | null;
}

export interface ConnectTokenResponseData {
  connectToken: string;
  expiresInSeconds: number;
  context: FinancialAccountContext;
  provider: FinancialAccountProvider;
  updateItemId?: string | null;
}

export interface RegisterBankConnectionResult {
  connection: BankConnection;
  accounts: FinancialAccount[];
  stats: {
    accounts_synced: number;
    accounts_created: number;
    accounts_updated: number;
    skipped_unsupported: number;
  };
}

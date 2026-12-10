import {
  BankConnection,
  BankSyncLog,
  ConnectTokenResponseData,
  FinancialAccountContext,
  RegisterBankConnectionResult,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class OpenFinanceApiError extends Error {
  status?: number;
  code?: string;
  details?: ValidationErrorDetail[];

  constructor(
    message: string,
    status?: number,
    code?: string,
    details?: ValidationErrorDetail[]
  ) {
    super(message);
    this.name = 'OpenFinanceApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new OpenFinanceApiError(
      'Sessão expirada ou não autenticada. Faça login novamente.',
      401
    );
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

function extractErrorMessage(
  data: { message?: string; details?: ValidationErrorDetail[] } | null,
  fallback: string
): string {
  if (data?.details && Array.isArray(data.details) && data.details.length > 0) {
    const joined = data.details.map((d) => d.msg).filter(Boolean).join(' | ');
    if (joined) return joined;
  }
  return data?.message || fallback;
}

/**
 * Solicita um Connect Token temporário ao backend para abrir o Pluggy Connect.
 * Endpoint: POST /api/v1/open-finance/connect-token
 */
export async function createOpenFinanceConnectToken(params: {
  context: FinancialAccountContext;
  connectionId?: number | string;
}): Promise<ConnectTokenResponseData> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/open-finance/connect-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(params),
    });
  } catch {
    throw new OpenFinanceApiError(
      'Erro de conexão ao iniciar integração Open Finance. Verifique se o backend está ativo.'
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Falha ao gerar token de conexão (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return data.data as ConnectTokenResponseData;
}

/**
 * Lista conexões bancárias do usuário no contexto informado.
 * Endpoint: GET /api/v1/open-finance/connections
 */
export async function listBankConnections(params?: {
  context?: FinancialAccountContext;
  includeDisconnected?: boolean;
}): Promise<BankConnection[]> {
  const query = new URLSearchParams();
  if (params?.context) query.append('context', params.context);
  if (params?.includeDisconnected) query.append('includeDisconnected', 'true');

  const url = `${API_BASE_URL}/open-finance/connections${query.toString() ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch {
    throw new OpenFinanceApiError('Erro de conexão ao carregar instituições bancárias.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Erro ao carregar conexões bancárias (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return (data?.data || []) as BankConnection[];
}

/**
 * Registra uma conexão criada no Pluggy Connect e importa contas/saldos iniciais.
 * Endpoint: POST /api/v1/open-finance/connections
 */
export async function registerBankConnection(params: {
  externalItemId: string;
  context: FinancialAccountContext;
}): Promise<RegisterBankConnectionResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/open-finance/connections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(params),
    });
  } catch {
    throw new OpenFinanceApiError('Erro de conexão ao registrar instituição bancária.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Erro ao importar contas da instituição (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return data.data as RegisterBankConnectionResult;
}

/**
 * Dispara sincronização manual de contas e saldos para uma conexão.
 * Endpoint: POST /api/v1/open-finance/connections/:id/sync
 */
export async function syncBankConnection(
  connectionId: number | string,
  context?: FinancialAccountContext
): Promise<RegisterBankConnectionResult> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/open-finance/connections/${encodeURIComponent(String(connectionId))}/sync${query}`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          ...getAuthHeader(),
        },
      }
    );
  } catch {
    throw new OpenFinanceApiError('Erro de conexão ao sincronizar contas bancárias.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Falha ao sincronizar conexão (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return data.data as RegisterBankConnectionResult;
}

/**
 * Desconecta uma instituição financeira preservando contas e histórico importados.
 * Endpoint: DELETE /api/v1/open-finance/connections/:id
 */
export async function disconnectBankConnection(
  connectionId: number | string,
  context?: FinancialAccountContext
): Promise<BankConnection> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/open-finance/connections/${encodeURIComponent(String(connectionId))}${query}`,
      {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          ...getAuthHeader(),
        },
      }
    );
  } catch {
    throw new OpenFinanceApiError('Erro de conexão ao desconectar instituição bancária.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Erro ao desconectar instituição (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return (data?.data?.connection || data?.data) as BankConnection;
}

/**
 * Consulta histórico de sincronizações de uma conexão.
 * Endpoint: GET /api/v1/open-finance/connections/:id/sync-logs
 */
export async function getBankConnectionSyncLogs(
  connectionId: number | string,
  context?: FinancialAccountContext
): Promise<BankSyncLog[]> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/open-finance/connections/${encodeURIComponent(String(connectionId))}/sync-logs${query}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...getAuthHeader(),
        },
      }
    );
  } catch {
    throw new OpenFinanceApiError('Erro de conexão ao consultar histórico de sincronizações.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new OpenFinanceApiError(
      extractErrorMessage(data, `Erro ao consultar histórico (${response.status})`),
      response.status,
      data?.error,
      data?.details
    );
  }

  return (data?.data || []) as BankSyncLog[];
}

import {
  CreateFinancialAccountPayload,
  FinancialAccount,
  FinancialAccountContext,
  FinancialAccountOrigin,
  FinancialAccountStatus,
  FinancialAccountType,
  FinancialAccountsListResponse,
  UpdateFinancialAccountPayload,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class FinancialAccountsApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'FinancialAccountsApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new FinancialAccountsApiError(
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
 * Lista contas financeiras do usuário autenticado.
 * Endpoint: GET /api/v1/financial-accounts
 */
export async function listFinancialAccounts(params?: {
  context?: FinancialAccountContext;
  type?: FinancialAccountType;
  status?: FinancialAccountStatus;
  origin?: FinancialAccountOrigin;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<FinancialAccountsListResponse> {
  const query = new URLSearchParams();
  if (params?.context) query.append('context', params.context);
  if (params?.type) query.append('type', params.type);
  if (params?.status) query.append('status', params.status);
  if (params?.origin) query.append('origin', params.origin);
  if (params?.search && params.search.trim()) query.append('search', params.search.trim());
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));

  const url = `${API_BASE_URL}/financial-accounts${query.toString() ? `?${query.toString()}` : ''}`;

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
    throw new FinancialAccountsApiError(
      'Erro de conexão ao carregar contas financeiras. Verifique se o servidor está ativo.'
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Erro ao carregar contas financeiras (${response.status})`),
      response.status,
      data?.details
    );
  }

  return data as FinancialAccountsListResponse;
}

/**
 * Consulta os detalhes de uma conta financeira.
 * Endpoint: GET /api/v1/financial-accounts/:id
 */
export async function getFinancialAccountById(
  id: number,
  context?: FinancialAccountContext
): Promise<FinancialAccount> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-accounts/${id}${query}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch {
    throw new FinancialAccountsApiError('Erro de conexão ao consultar detalhes da conta.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Conta financeira não encontrada (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.account || data?.data) as FinancialAccount;
}

/**
 * Cadastra uma nova conta financeira.
 * Endpoint: POST /api/v1/financial-accounts
 */
export async function createFinancialAccount(
  payload: CreateFinancialAccountPayload
): Promise<FinancialAccount> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FinancialAccountsApiError('Erro de conexão ao cadastrar conta financeira.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Erro ao cadastrar conta financeira (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.account || data?.data) as FinancialAccount;
}

/**
 * Atualiza uma conta financeira existente.
 * Endpoint: PUT /api/v1/financial-accounts/:id
 */
export async function updateFinancialAccount(
  id: number,
  payload: UpdateFinancialAccountPayload,
  context?: FinancialAccountContext
): Promise<FinancialAccount> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-accounts/${id}${query}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FinancialAccountsApiError('Erro de conexão ao atualizar conta financeira.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Erro ao atualizar conta financeira (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.account || data?.data) as FinancialAccount;
}

/**
 * Arquiva uma conta financeira (exclusão lógica).
 * Endpoint: PATCH /api/v1/financial-accounts/:id/archive
 */
export async function archiveFinancialAccount(
  id: number,
  context?: FinancialAccountContext
): Promise<FinancialAccount> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-accounts/${id}/archive${query}`, {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch {
    throw new FinancialAccountsApiError('Erro de conexão ao arquivar conta financeira.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Erro ao arquivar conta financeira (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.account || data?.data) as FinancialAccount;
}

/**
 * Restaura uma conta financeira arquivada.
 * Endpoint: PATCH /api/v1/financial-accounts/:id/restore
 */
export async function restoreFinancialAccount(
  id: number,
  context?: FinancialAccountContext
): Promise<FinancialAccount> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-accounts/${id}/restore${query}`, {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch {
    throw new FinancialAccountsApiError('Erro de conexão ao restaurar conta financeira.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new FinancialAccountsApiError(
      extractErrorMessage(data, `Erro ao restaurar conta financeira (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.account || data?.data) as FinancialAccount;
}

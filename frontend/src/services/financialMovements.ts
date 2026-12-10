import {
  CreateFinancialMovementPayload,
  CreateFinancialMovementResult,
  FinancialAccountContext,
  FinancialMovement,
  FinancialMovementsListResponse,
  MovementDeleteScope,
  MovementDueFilter,
  MovementSort,
  MovementStatus,
  MovementType,
  UpdateFinancialMovementPayload,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class FinancialMovementsApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'FinancialMovementsApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new FinancialMovementsApiError('Sessão expirada ou não autenticada.', 401);
  }
  return { Authorization: `Bearer ${token}` };
}

function extractMessage(
  data: { message?: string; details?: ValidationErrorDetail[] } | null,
  fallback: string
): string {
  if (data?.details && Array.isArray(data.details) && data.details.length > 0) {
    const joined = data.details.map((d) => d.msg).filter(Boolean).join(' | ');
    if (joined) return joined;
  }
  return data?.message || fallback;
}

export async function listFinancialMovements(params?: {
  context?: FinancialAccountContext;
  type?: MovementType;
  status?: MovementStatus;
  dueFilter?: MovementDueFilter;
  sort?: MovementSort;
  financialAccountId?: number;
  categoryId?: number;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<FinancialMovementsListResponse> {
  const query = new URLSearchParams();
  if (params?.context) query.append('context', params.context);
  if (params?.type) query.append('type', params.type);
  if (params?.status) query.append('status', params.status);
  if (params?.dueFilter) query.append('dueFilter', params.dueFilter);
  if (params?.sort) query.append('sort', params.sort);
  if (params?.financialAccountId) {
    query.append('financialAccountId', String(params.financialAccountId));
  }
  if (params?.categoryId) query.append('categoryId', String(params.categoryId));
  if (params?.dateFrom) query.append('dateFrom', params.dateFrom);
  if (params?.dateTo) query.append('dateTo', params.dateTo);
  if (params?.search && params.search.trim()) query.append('search', params.search.trim());
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));

  const url = `${API_BASE_URL}/financial-movements${query.toString() ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeader() },
    });
  } catch {
    throw new FinancialMovementsApiError('Erro de conexão ao carregar movimentações.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FinancialMovementsApiError(
      extractMessage(data, `Erro ao carregar movimentações (${response.status})`),
      response.status,
      data?.details
    );
  }

  return data as FinancialMovementsListResponse;
}

export async function createFinancialMovement(
  payload: CreateFinancialMovementPayload
): Promise<CreateFinancialMovementResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-movements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FinancialMovementsApiError('Erro de conexão ao criar lançamento.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FinancialMovementsApiError(
      extractMessage(data, `Erro ao criar lançamento (${response.status})`),
      response.status,
      data?.details
    );
  }

  return data.data as CreateFinancialMovementResult;
}

export async function updateFinancialMovement(
  id: number,
  payload: UpdateFinancialMovementPayload,
  context?: FinancialAccountContext
): Promise<FinancialMovement> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-movements/${id}${query}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new FinancialMovementsApiError('Erro de conexão ao atualizar lançamento.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FinancialMovementsApiError(
      extractMessage(data, `Erro ao atualizar lançamento (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.movement || data?.data) as FinancialMovement;
}

export async function updateFinancialMovementStatus(
  id: number,
  status: MovementStatus,
  context?: FinancialAccountContext,
  financialAccountId?: number
): Promise<FinancialMovement> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-movements/${id}/status${query}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify({
        status,
        ...(financialAccountId ? { financial_account_id: financialAccountId } : {}),
      }),
    });
  } catch {
    throw new FinancialMovementsApiError('Erro de conexão ao atualizar status.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FinancialMovementsApiError(
      extractMessage(data, `Erro ao atualizar status (${response.status})`),
      response.status
    );
  }

  return (data?.data?.movement || data?.data) as FinancialMovement;
}

export async function deleteFinancialMovement(
  id: number,
  context?: FinancialAccountContext,
  scope: MovementDeleteScope = 'single'
): Promise<{ deleted: boolean; deleted_count?: number; scope?: MovementDeleteScope }> {
  const query = new URLSearchParams();
  if (context) query.append('context', context);
  if (scope && scope !== 'single') query.append('scope', scope);
  const qs = query.toString() ? `?${query.toString()}` : '';

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/financial-movements/${id}${qs}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json', ...getAuthHeader() },
    });
  } catch {
    throw new FinancialMovementsApiError('Erro de conexão ao excluir lançamento.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FinancialMovementsApiError(
      extractMessage(data, `Erro ao excluir lançamento (${response.status})`),
      response.status
    );
  }

  return (data?.data || { deleted: true, deleted_count: 1, scope }) as {
    deleted: boolean;
    deleted_count?: number;
    scope?: MovementDeleteScope;
  };
}

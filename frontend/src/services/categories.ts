import {
  CategoriesListResponse,
  Category,
  CategoryStatus,
  CategoryType,
  CreateCategoryPayload,
  FinancialAccountContext,
  UpdateCategoryPayload,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class CategoriesApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'CategoriesApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new CategoriesApiError('Sessão expirada ou não autenticada.', 401);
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

export async function listCategories(params?: {
  context?: FinancialAccountContext;
  type?: CategoryType;
  status?: CategoryStatus;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<CategoriesListResponse> {
  const query = new URLSearchParams();
  if (params?.context) query.append('context', params.context);
  if (params?.type) query.append('type', params.type);
  if (params?.status) query.append('status', params.status);
  if (params?.search && params.search.trim()) query.append('search', params.search.trim());
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));

  const url = `${API_BASE_URL}/categories${query.toString() ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeader() },
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao carregar categorias.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao carregar categorias (${response.status})`),
      response.status,
      data?.details
    );
  }

  return data as CategoriesListResponse;
}

export async function createCategory(payload: CreateCategoryPayload): Promise<Category> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao criar categoria.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao criar categoria (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.category || data?.data) as Category;
}

export async function seedDefaultCategories(
  context: FinancialAccountContext
): Promise<{ created_count: number; categories: Category[] }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/categories/seed-defaults`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify({ context }),
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao criar categorias padrão.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao criar categorias padrão (${response.status})`),
      response.status,
      data?.details
    );
  }

  return data.data as { created_count: number; categories: Category[] };
}

export async function updateCategory(
  id: number,
  payload: UpdateCategoryPayload,
  context?: FinancialAccountContext
): Promise<Category> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/categories/${id}${query}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao atualizar categoria.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao atualizar categoria (${response.status})`),
      response.status,
      data?.details
    );
  }

  return (data?.data?.category || data?.data) as Category;
}

export async function archiveCategory(
  id: number,
  context?: FinancialAccountContext
): Promise<Category> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/categories/${id}/archive${query}`, {
      method: 'PATCH',
      headers: { Accept: 'application/json', ...getAuthHeader() },
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao arquivar categoria.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao arquivar categoria (${response.status})`),
      response.status
    );
  }

  return (data?.data?.category || data?.data) as Category;
}

export async function restoreCategory(
  id: number,
  context?: FinancialAccountContext
): Promise<Category> {
  const query = context ? `?context=${encodeURIComponent(context)}` : '';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/categories/${id}/restore${query}`, {
      method: 'PATCH',
      headers: { Accept: 'application/json', ...getAuthHeader() },
    });
  } catch {
    throw new CategoriesApiError('Erro de conexão ao restaurar categoria.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new CategoriesApiError(
      extractMessage(data, `Erro ao restaurar categoria (${response.status})`),
      response.status
    );
  }

  return (data?.data?.category || data?.data) as Category;
}

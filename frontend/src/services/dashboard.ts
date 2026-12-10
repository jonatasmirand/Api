import {
  DashboardSummaryData,
  FinancialAccountContext,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class DashboardApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'DashboardApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new DashboardApiError('Sessão expirada ou não autenticada.', 401);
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

export async function getDashboardSummary(params?: {
  context?: FinancialAccountContext;
  year?: number;
  month?: number;
}): Promise<DashboardSummaryData> {
  const query = new URLSearchParams();
  if (params?.context) query.set('context', params.context);
  if (params?.year) query.set('year', String(params.year));
  if (params?.month) query.set('month', String(params.month));

  const qs = query.toString();
  const url = `${API_BASE_URL}/dashboard/summary${qs ? `?${qs}` : ''}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
    });

    const body = await response.json().catch(() => null);

    if (!response.ok) {
      throw new DashboardApiError(
        extractMessage(body, 'Não foi possível carregar os dados do dashboard.'),
        response.status,
        body?.details
      );
    }

    return body.data as DashboardSummaryData;
  } catch (err) {
    if (err instanceof DashboardApiError) throw err;
    throw new DashboardApiError(
      'Erro de conexão ao carregar o dashboard. Verifique se a API está ativa.'
    );
  }
}

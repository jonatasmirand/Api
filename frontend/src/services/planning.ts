import {
  BudgetItem,
  CreateBudgetPayload,
  CreateGoalPayload,
  FinancialAccountContext,
  FinancialGoalItem,
  PlanningForecastData,
  PlanningOverviewData,
  UpdateBudgetPayload,
  UpdateGoalPayload,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class PlanningApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'PlanningApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new PlanningApiError('Sessão expirada ou não autenticada.', 401);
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

async function requestPlanning<T>(
  path: string,
  options: RequestInit,
  fallbackError: string
): Promise<T> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
        ...(options.headers || {}),
      },
    });

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new PlanningApiError(
        extractMessage(body, fallbackError),
        response.status,
        body?.details
      );
    }

    return body as T;
  } catch (err) {
    if (err instanceof PlanningApiError) throw err;
    throw new PlanningApiError(
      'Erro de conexão com a API. Verifique se o backend está em execução.'
    );
  }
}

export async function getPlanningOverview(params?: {
  context?: FinancialAccountContext;
  year?: number;
  month?: number;
}): Promise<PlanningOverviewData> {
  const query = new URLSearchParams();
  if (params?.context) query.set('context', params.context);
  if (params?.year) query.set('year', String(params.year));
  if (params?.month) query.set('month', String(params.month));
  const qs = query.toString();

  const res = await requestPlanning<{ data: PlanningOverviewData }>(
    `/planning/overview${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    'Não foi possível carregar o planejamento financeiro.'
  );
  return res.data;
}

export async function createBudget(payload: CreateBudgetPayload): Promise<BudgetItem> {
  const res = await requestPlanning<{ data: BudgetItem }>(
    '/planning/budgets',
    { method: 'POST', body: JSON.stringify(payload) },
    'Não foi possível criar o orçamento.'
  );
  return res.data;
}

export async function updateBudget(
  id: number,
  payload: UpdateBudgetPayload,
  context?: FinancialAccountContext
): Promise<BudgetItem> {
  const qs = context ? `?context=${context}` : '';
  const res = await requestPlanning<{ data: BudgetItem }>(
    `/planning/budgets/${id}${qs}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    'Não foi possível atualizar o orçamento.'
  );
  return res.data;
}

export async function deleteBudget(
  id: number,
  context?: FinancialAccountContext
): Promise<void> {
  const qs = context ? `?context=${context}` : '';
  await requestPlanning<{ message: string }>(
    `/planning/budgets/${id}${qs}`,
    { method: 'DELETE' },
    'Não foi possível remover o orçamento.'
  );
}

export async function copyPreviousMonthBudgets(payload: {
  context: FinancialAccountContext;
  year: number;
  month: number;
}): Promise<{ message: string; copied_count: number; skipped_count: number }> {
  const res = await requestPlanning<{
    message: string;
    data: { copied_count: number; skipped_count: number };
  }>(
    '/planning/budgets/copy-previous',
    { method: 'POST', body: JSON.stringify(payload) },
    'Não foi possível copiar os orçamentos do mês anterior.'
  );
  return {
    message: res.message,
    copied_count: res.data.copied_count,
    skipped_count: res.data.skipped_count,
  };
}

export async function createFinancialGoal(
  payload: CreateGoalPayload
): Promise<FinancialGoalItem> {
  const res = await requestPlanning<{ data: FinancialGoalItem }>(
    '/planning/goals',
    { method: 'POST', body: JSON.stringify(payload) },
    'Não foi possível criar a meta financeira.'
  );
  return res.data;
}

export async function updateFinancialGoal(
  id: number,
  payload: UpdateGoalPayload,
  context?: FinancialAccountContext
): Promise<FinancialGoalItem> {
  const qs = context ? `?context=${context}` : '';
  const res = await requestPlanning<{ data: FinancialGoalItem }>(
    `/planning/goals/${id}${qs}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    'Não foi possível atualizar a meta financeira.'
  );
  return res.data;
}

export async function contributeFinancialGoal(
  id: number,
  amount: number,
  context?: FinancialAccountContext
): Promise<FinancialGoalItem> {
  const qs = context ? `?context=${context}` : '';
  const res = await requestPlanning<{ data: FinancialGoalItem }>(
    `/planning/goals/${id}/contribute${qs}`,
    { method: 'PATCH', body: JSON.stringify({ amount }) },
    'Não foi possível registrar a movimentação na meta.'
  );
  return res.data;
}

export async function deleteFinancialGoal(
  id: number,
  context?: FinancialAccountContext
): Promise<void> {
  const qs = context ? `?context=${context}` : '';
  await requestPlanning<{ message: string }>(
    `/planning/goals/${id}${qs}`,
    { method: 'DELETE' },
    'Não foi possível remover a meta financeira.'
  );
}

export async function getPlanningForecast(params?: {
  context?: FinancialAccountContext;
  months?: number;
}): Promise<PlanningForecastData> {
  const query = new URLSearchParams();
  if (params?.context) query.set('context', params.context);
  if (params?.months) query.set('months', String(params.months));
  const qs = query.toString();

  const res = await requestPlanning<{ data: PlanningForecastData }>(
    `/planning/forecast${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    'Não foi possível carregar a projeção de fluxo futuro.'
  );
  return res.data;
}

import {
  FinancialAccountContext,
  ReportOverviewData,
  ReportStatusFilter,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class ReportsApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'ReportsApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new ReportsApiError('Sessão expirada ou não autenticada.', 401);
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

export interface ReportQueryParams {
  context?: FinancialAccountContext;
  dateFrom?: string;
  dateTo?: string;
  financialAccountId?: number;
  status?: ReportStatusFilter;
}

function buildReportQuery(params?: ReportQueryParams): string {
  const query = new URLSearchParams();
  if (params?.context) query.set('context', params.context);
  if (params?.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params?.dateTo) query.set('dateTo', params.dateTo);
  if (params?.financialAccountId) {
    query.set('financialAccountId', String(params.financialAccountId));
  }
  if (params?.status) query.set('status', params.status);
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export async function getReportOverview(
  params?: ReportQueryParams
): Promise<ReportOverviewData> {
  const url = `${API_BASE_URL}/reports/overview${buildReportQuery(params)}`;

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
      throw new ReportsApiError(
        extractMessage(body, 'Não foi possível gerar o relatório financeiro.'),
        response.status,
        body?.details
      );
    }

    return body.data as ReportOverviewData;
  } catch (err) {
    if (err instanceof ReportsApiError) throw err;
    throw new ReportsApiError(
      'Erro de conexão com a API ao carregar relatórios.'
    );
  }
}

export async function downloadReportCsv(params?: ReportQueryParams): Promise<string> {
  const url = `${API_BASE_URL}/reports/export/csv${buildReportQuery(params)}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        ...getAuthHeader(),
      },
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ReportsApiError(
        extractMessage(body, 'Não foi possível exportar o arquivo CSV.'),
        response.status,
        body?.details
      );
    }

    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : 'relatorio-fingestao.csv';

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);

    return filename;
  } catch (err) {
    if (err instanceof ReportsApiError) throw err;
    throw new ReportsApiError(
      'Erro de conexão ao exportar o relatório em CSV.'
    );
  }
}

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useFinancialContext } from '@/contexts/FinancialContext';
import { PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Badge } from '@/components/data-display/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/forms/Select';
import { Toast } from '@/components/feedback/Toast';
import { listFinancialAccounts } from '@/services/financialAccounts';
import {
  downloadReportCsv,
  getReportOverview,
  ReportsApiError,
} from '@/services/reports';
import {
  FinancialAccount,
  ReportCashflowPoint,
  ReportCategoryItem,
  ReportOverviewData,
  ReportStatusFilter,
} from '@/types';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTH_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

type PeriodPreset = 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months' | 'this_year' | 'custom';
type ReportTab = 'cashflow' | 'categories' | 'dre' | 'accounts';

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPresetRange(preset: Exclude<PeriodPreset, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  if (preset === 'this_month') {
    const start = new Date(year, month, 1);
    const end = new Date(year, month + 1, 0);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }
  if (preset === 'last_month') {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }
  if (preset === 'last_3_months') {
    const start = new Date(year, month - 2, 1);
    const end = new Date(year, month + 1, 0);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }
  if (preset === 'last_6_months') {
    const start = new Date(year, month - 5, 1);
    const end = new Date(year, month + 1, 0);
    return { from: toIsoDate(start), to: toIsoDate(end) };
  }
  // this_year
  return {
    from: `${year}-01-01`,
    to: `${year}-12-31`,
  };
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    const k = value / 1_000;
    return `R$ ${Number.isInteger(k) ? k : k.toFixed(1).replace('.', ',')}k`;
  }
  return `R$ ${Math.round(value)}`;
}

function formatDateBr(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function CategoryDonut({
  items,
  total,
}: {
  items: ReportCategoryItem[];
  total: number;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    const top = items.slice(0, 7);
    const othersTotal = items.slice(7).reduce((sum, item) => sum + item.total, 0);
    const list =
      othersTotal > 0
        ? [
            ...top,
            {
              category_id: -1,
              name: 'Outras',
              color: '#94A3B8',
              total: othersTotal,
              paid: 0,
              pending: 0,
              count: items.slice(7).reduce((sum, item) => sum + item.count, 0),
              percentage: total > 0 ? Math.round((othersTotal / total) * 1000) / 10 : 0,
            },
          ]
        : top;

    return list.reduce<Array<ReportCategoryItem & { length: number; offset: number }>>(
      (acc, item) => {
        const offset = acc.reduce((sum, s) => sum + s.length, 0);
        const length = total > 0 ? (item.total / total) * circumference : 0;
        acc.push({ ...item, length, offset });
        return acc;
      },
      []
    );
  }, [items, total, circumference]);

  return (
    <div className="relative w-40 h-40 mx-auto flex-shrink-0">
      <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
        <circle cx="72" cy="72" r={radius} fill="none" stroke="#E5ECE7" strokeWidth="18" />
        {segments.map((seg) => (
          <circle
            key={`${seg.category_id ?? 'none'}-${seg.name}`}
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth="18"
            strokeDasharray={`${Math.max(seg.length - 1, 0)} ${circumference}`}
            strokeDashoffset={-seg.offset}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
          Total
        </span>
        <span className="text-sm font-bold text-neutral-900 mt-0.5">
          {formatCompactCurrency(total)}
        </span>
      </div>
    </div>
  );
}

export default function RelatoriosPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();

  const initialRange = useMemo(() => getPresetRange('last_6_months'), []);
  const [preset, setPreset] = useState<PeriodPreset>('last_6_months');
  const [dateFrom, setDateFrom] = useState<string>(initialRange.from);
  const [dateTo, setDateTo] = useState<string>(initialRange.to);
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('all');

  const [activeTab, setActiveTab] = useState<ReportTab>('cashflow');
  const [categoryView, setCategoryView] = useState<'expenses' | 'incomes'>('expenses');
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);

  const [report, setReport] = useState<ReportOverviewData | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    visible: boolean;
    variant: 'success' | 'error' | 'info' | 'warning';
    title: string;
    description?: string;
  }>({ visible: false, variant: 'success', title: '' });

  const showToast = useCallback(
    (
      title: string,
      description?: string,
      variant: 'success' | 'error' | 'info' | 'warning' = 'success'
    ) => {
      setToast({ visible: true, title, description, variant });
    },
    []
  );

  // Reset de conta ao trocar contexto Pessoal / Empresarial
  const [prevContext, setPrevContext] = useState(context);
  if (prevContext !== context) {
    setPrevContext(context);
    setAccountFilter('all');
  }

  const handleSelectPreset = (nextPreset: Exclude<PeriodPreset, 'custom'>) => {
    const range = getPresetRange(nextPreset);
    setPreset(nextPreset);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const loadAccounts = useCallback(async () => {
    if (!isHydrated) return;
    try {
      const res = await listFinancialAccounts({ context, limit: 100 });
      setAccounts(res.data || []);
    } catch {
      setAccounts([]);
    }
  }, [context, isHydrated]);

  const loadReport = useCallback(async () => {
    if (!isHydrated) return;
    if (dateFrom > dateTo) {
      setFetchError('A data inicial não pode ser posterior à data final.');
      return;
    }

    setIsLoading(true);
    setFetchError(null);
    try {
      const data = await getReportOverview({
        context,
        dateFrom,
        dateTo,
        financialAccountId: accountFilter === 'all' ? undefined : Number(accountFilter),
        status: statusFilter,
      });
      setReport(data);
    } catch (err) {
      const msg =
        err instanceof ReportsApiError
          ? err.message
          : 'Não foi possível carregar os relatórios financeiros.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [context, dateFrom, dateTo, accountFilter, statusFilter, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    async function runAccounts() {
      try {
        const res = await listFinancialAccounts({ context, limit: 100 });
        if (!cancelled) setAccounts(res.data || []);
      } catch {
        if (!cancelled) setAccounts([]);
      }
    }

    runAccounts();
    return () => {
      cancelled = true;
    };
  }, [context, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    if (dateFrom > dateTo) {
      queueMicrotask(() =>
        setFetchError('A data inicial não pode ser posterior à data final.')
      );
      return;
    }

    let cancelled = false;

    async function runReport() {
      setIsLoading(true);
      setFetchError(null);
      try {
        const data = await getReportOverview({
          context,
          dateFrom,
          dateTo,
          financialAccountId: accountFilter === 'all' ? undefined : Number(accountFilter),
          status: statusFilter,
        });
        if (!cancelled) setReport(data);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof ReportsApiError
              ? err.message
              : 'Não foi possível carregar os relatórios financeiros.';
          setFetchError(msg);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    runReport();
    return () => {
      cancelled = true;
    };
  }, [context, dateFrom, dateTo, accountFilter, statusFilter, isHydrated]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const filename = await downloadReportCsv({
        context,
        dateFrom,
        dateTo,
        financialAccountId: accountFilter === 'all' ? undefined : Number(accountFilter),
        status: statusFilter,
      });
      showToast('Exportação concluída', `Arquivo "${filename}" baixado com sucesso.`);
    } catch (err) {
      const msg =
        err instanceof ReportsApiError ? err.message : 'Erro ao exportar CSV.';
      showToast('Erro na exportação', msg, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintPdf = () => {
    if (!report) return;
    const printWin = window.open('', '_blank', 'width=980,height=780');
    if (!printWin) {
      showToast(
        'Pop-up bloqueado',
        'Permita pop-ups para gerar a visualização de impressão em PDF.',
        'warning'
      );
      return;
    }

    const { kpis, cashflow_monthly, by_category, by_account } = report;

    const dreIncomesRows = by_category.incomes
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.name)}</td><td class="num pos">${formatCurrency(c.total)}</td><td class="num">${c.percentage}%</td></tr>`
      )
      .join('');

    const dreExpensesRows = by_category.expenses
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.name)}</td><td class="num neg">-${formatCurrency(c.total)}</td><td class="num">${c.percentage}%</td></tr>`
      )
      .join('');

    const monthlyRows = cashflow_monthly
      .map(
        (m) =>
          `<tr>
            <td>${MONTH_NAMES[m.month - 1]}/${m.year}</td>
            <td class="num pos">${formatCurrency(m.income)}</td>
            <td class="num neg">${formatCurrency(m.expense)}</td>
            <td class="num ${m.net >= 0 ? 'pos' : 'neg'}">${formatCurrency(m.net)}</td>
            <td class="num">${formatCurrency(m.cumulative_net)}</td>
          </tr>`
      )
      .join('');

    const accountsRows = by_account
      .map(
        (a) =>
          `<tr>
            <td>${escapeHtml(a.name)}</td>
            <td class="num pos">${formatCurrency(a.income)}</td>
            <td class="num neg">${formatCurrency(a.expense)}</td>
            <td class="num">${formatCurrency(a.net)}</td>
            <td class="num"><strong>${formatCurrency(a.current_balance)}</strong></td>
          </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Demonstrativo Financeiro FinGestão (${formatDateBr(dateFrom)} a ${formatDateBr(dateTo)})</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #1a201d; margin: 28px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #2E9658; padding-bottom: 12px; margin-bottom: 20px; }
    .brand { font-size: 20px; font-weight: 700; color: #1F6B43; }
    .meta { text-align: right; color: #4b5563; font-size: 11px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 22px; }
    .kpi { border: 1px solid #d7e2da; border-radius: 8px; padding: 10px; background: #f8fbf9; }
    .kpi .lbl { font-size: 10px; text-transform: uppercase; color: #4b5563; font-weight: 700; }
    .kpi .val { font-size: 16px; font-weight: 700; margin-top: 4px; }
    h2 { font-size: 14px; color: #1F6B43; margin: 20px 0 8px; border-bottom: 1px solid #e3e9e4; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #e8efea; text-align: left; }
    th { background: #f3f7f4; font-size: 11px; text-transform: uppercase; color: #374151; }
    .num { text-align: right; white-space: nowrap; }
    .pos { color: #1F6B43; font-weight: 600; }
    .neg { color: #b91c1c; font-weight: 600; }
    .total-row td { background: #eef6f0; font-weight: 700; border-top: 1px solid #2E9658; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">FinGestão — Demonstrativo Financeiro</div>
      <div>Contexto: <strong>${escapeHtml(contextLabel)}</strong></div>
    </div>
    <div class="meta">
      Período: <strong>${formatDateBr(dateFrom)} a ${formatDateBr(dateTo)}</strong><br/>
      Emitido em: ${new Date().toLocaleString('pt-BR')}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="lbl">Receitas</div><div class="val pos">${formatCurrency(kpis.total_income)}</div></div>
    <div class="kpi"><div class="lbl">Despesas</div><div class="val neg">${formatCurrency(kpis.total_expense)}</div></div>
    <div class="kpi"><div class="lbl">Resultado Líquido</div><div class="val ${kpis.net_result >= 0 ? 'pos' : 'neg'}">${formatCurrency(kpis.net_result)}</div></div>
    <div class="kpi"><div class="lbl">Patrimônio Atual</div><div class="val">${formatCurrency(kpis.current_patrimony)}</div></div>
  </div>

  <h2>DRE Simplificada (Demonstrativo de Resultado)</h2>
  <table>
    <thead><tr><th>Categoria</th><th class="num">Valor</th><th class="num">Participação</th></tr></thead>
    <tbody>
      ${dreIncomesRows || '<tr><td colspan="3">Sem receitas no período</td></tr>'}
      <tr class="total-row"><td>Total de Receitas</td><td class="num pos">${formatCurrency(kpis.total_income)}</td><td class="num">100%</td></tr>
      ${dreExpensesRows || '<tr><td colspan="3">Sem despesas no período</td></tr>'}
      <tr class="total-row"><td>Total de Despesas</td><td class="num neg">-${formatCurrency(kpis.total_expense)}</td><td class="num">100%</td></tr>
      <tr class="total-row"><td>Resultado Líquido (Taxa de Economia: ${kpis.savings_rate}%)</td><td class="num ${kpis.net_result >= 0 ? 'pos' : 'neg'}">${formatCurrency(kpis.net_result)}</td><td class="num">—</td></tr>
    </tbody>
  </table>

  <h2>Fluxo de Caixa Mensal</h2>
  <table>
    <thead><tr><th>Mês</th><th class="num">Receitas</th><th class="num">Despesas</th><th class="num">Resultado</th><th class="num">Acumulado</th></tr></thead>
    <tbody>${monthlyRows}</tbody>
  </table>

  <h2>Resumo por Conta Financeira</h2>
  <table>
    <thead><tr><th>Conta</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Líquido no Período</th><th class="num">Saldo Atual</th></tr></thead>
    <tbody>${accountsRows || '<tr><td colspan="5">Sem contas ativas</td></tr>'}</tbody>
  </table>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 250);
  };

  const kpis = report?.kpis;
  const cashflow: ReportCashflowPoint[] = useMemo(
    () => report?.cashflow_monthly ?? [],
    [report]
  );

  const cashflowPeak = useMemo(() => {
    const maxVal = cashflow.reduce(
      (max, item) => Math.max(max, item.income, item.expense),
      0
    );
    return maxVal > 0 ? maxVal * 1.12 : 1000;
  }, [cashflow]);

  const focusedCashflowPoint = useMemo(() => {
    if (cashflow.length === 0) return null;
    if (hoveredYm) {
      const match = cashflow.find((m) => m.ym === hoveredYm);
      if (match) return match;
    }
    return cashflow[cashflow.length - 1];
  }, [cashflow, hoveredYm]);

  const activeCategories =
    categoryView === 'expenses'
      ? report?.by_category.expenses || []
      : report?.by_category.incomes || [];
  const activeCategoriesTotal =
    categoryView === 'expenses'
      ? kpis?.total_expense ?? 0
      : kpis?.total_income ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="Relatórios Financeiros"
        description={`Demonstrativos consolidados, fluxo de caixa e exportação de dados do contexto ${contextLabel}.`}
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'personal' ? 'success' : 'default'}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Relatórios' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePrintPdf}
              disabled={isLoading || !report}
            >
              Imprimir / PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExportCsv}
              disabled={isExporting || isLoading}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              {isExporting ? 'Exportando...' : 'Exportar Excel (CSV)'}
            </Button>
          </div>
        }
      />

      {/* Barra de Filtros */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'this_month', label: 'Este mês' },
              { key: 'last_month', label: 'Mês passado' },
              { key: 'last_3_months', label: 'Últimos 3 meses' },
              { key: 'last_6_months', label: 'Últimos 6 meses' },
              { key: 'this_year', label: 'Este ano' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelectPreset(item.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                preset === item.key
                  ? 'bg-[#E8F5EC] border-[#2E9658] text-[#1F6B43]'
                  : 'bg-white border-[#E3E9E4] text-neutral-700 hover:bg-[#F6F9F6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-neutral-800 mb-1">
              Data inicial
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPreset('custom');
                setDateFrom(e.target.value);
              }}
              className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-800 mb-1">
              Data final
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPreset('custom');
                setDateTo(e.target.value);
              }}
              className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <Select
            label="Conta Financeira"
            value={accountFilter}
            onChange={(value) => setAccountFilter(value)}
            options={[
              { value: 'all', label: 'Todas as contas' },
              ...accounts.map((acc) => ({
                value: String(acc.id),
                label: acc.name,
              })),
            ]}
          />

          <Select
            label="Situação dos Lançamentos"
            value={statusFilter}
            onChange={(value) => setStatusFilter(value as ReportStatusFilter)}
            options={[
              { value: 'all', label: 'Pagos e pendentes' },
              { value: 'paid', label: 'Somente realizados (pagos)' },
              { value: 'pending', label: 'Somente pendentes' },
            ]}
          />
        </div>
      </Card>

      {fetchError && (
        <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-red-900">Não foi possível gerar o relatório</p>
              <p className="text-xs text-red-800 mt-0.5">{fetchError}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                loadAccounts();
                loadReport();
              }}
            >
              Tentar novamente
            </Button>
          </div>
        </Card>
      )}

      {/* 4 KPIs do Período */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
            Receitas no Período
          </p>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p className="text-2xl font-bold text-[#1F6B43] mt-1">
              {formatCurrency(kpis?.total_income ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            Média mensal: <strong className="text-neutral-900">{formatCurrency(kpis?.avg_monthly_income ?? 0)}</strong>
          </p>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
            Despesas no Período
          </p>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p className="text-2xl font-bold text-red-700 mt-1">
              {formatCurrency(kpis?.total_expense ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            Média mensal: <strong className="text-neutral-900">{formatCurrency(kpis?.avg_monthly_expense ?? 0)}</strong>
          </p>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Resultado Líquido
            </p>
            {!isLoading && (
              <Badge variant={(kpis?.savings_rate ?? 0) >= 0 ? 'success' : 'error'} size="sm">
                Margem {kpis?.savings_rate ?? 0}%
              </Badge>
            )}
          </div>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p
              className={`text-2xl font-bold mt-1 ${
                (kpis?.net_result ?? 0) >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
              }`}
            >
              {(kpis?.net_result ?? 0) > 0 ? '+' : ''}
              {formatCurrency(kpis?.net_result ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            {kpis?.movements_count ?? 0} lançamentos ({kpis?.income_count ?? 0} receitas ·{' '}
            {kpis?.expense_count ?? 0} despesas)
          </p>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
            Patrimônio Atual
          </p>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p
              className={`text-2xl font-bold mt-1 ${
                (kpis?.current_patrimony ?? 0) < 0 ? 'text-red-700' : 'text-neutral-900'
              }`}
            >
              {formatCurrency(kpis?.current_patrimony ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            Soma atual de todas as contas ativas ({contextLabel})
          </p>
        </Card>
      </div>

      {/* Abas Analíticas */}
      <div className="inline-flex flex-wrap bg-white border border-[#E3E9E4] rounded-xl p-1 gap-1">
        {(
          [
            { key: 'cashflow', label: 'Fluxo de Caixa' },
            { key: 'categories', label: 'Por Categoria' },
            { key: 'dre', label: 'DRE Simplificada' },
            { key: 'accounts', label: 'Por Conta & Maiores Gastos' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? 'bg-[#2E9658] text-white'
                : 'text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ABA 1: FLUXO DE CAIXA */}
      {activeTab === 'cashflow' && (
        <div className="space-y-5">
          <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Evolução Mensal do Fluxo de Caixa
                </h3>
                <p className="text-xs text-neutral-600">
                  Período de {formatDateBr(dateFrom)} a {formatDateBr(dateTo)}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold text-neutral-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#2E9658]" />
                  Receitas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  Despesas
                </span>
              </div>
            </div>

            {focusedCashflowPoint && !isLoading && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] mb-4 text-xs">
                <div>
                  <p className="text-neutral-600">Mês selecionado</p>
                  <p className="text-sm font-bold text-neutral-900">
                    {MONTH_NAMES[focusedCashflowPoint.month - 1]}/{focusedCashflowPoint.year}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Receitas</p>
                  <p className="text-sm font-bold text-[#1F6B43]">
                    {formatCurrency(focusedCashflowPoint.income)}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Despesas</p>
                  <p className="text-sm font-bold text-red-700">
                    {formatCurrency(focusedCashflowPoint.expense)}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Saldo do mês / Acumulado</p>
                  <p
                    className={`text-sm font-bold ${
                      focusedCashflowPoint.net >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(focusedCashflowPoint.net)}{' '}
                    <span className="text-neutral-600 font-medium">
                      ({formatCurrency(focusedCashflowPoint.cumulative_net)})
                    </span>
                  </p>
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="h-56 bg-neutral-100 rounded-xl animate-pulse" />
            ) : (
              <div className="overflow-x-auto pb-2">
                <div
                  className="grid gap-2 items-end h-56 border-b border-[#E3E9E4] pb-2 min-w-[420px]"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, cashflow.length)}, minmax(44px, 1fr))`,
                  }}
                >
                  {cashflow.map((point) => {
                    const incPct = Math.max(
                      point.income > 0 ? 4 : 0,
                      Math.round((point.income / cashflowPeak) * 100)
                    );
                    const expPct = Math.max(
                      point.expense > 0 ? 4 : 0,
                      Math.round((point.expense / cashflowPeak) * 100)
                    );
                    const isHover = hoveredYm === point.ym;

                    return (
                      <button
                        key={point.ym}
                        type="button"
                        onMouseEnter={() => setHoveredYm(point.ym)}
                        onMouseLeave={() => setHoveredYm(null)}
                        onFocus={() => setHoveredYm(point.ym)}
                        className={`flex flex-col items-center h-full justify-end rounded-xl px-1 pt-2 transition-colors cursor-pointer ${
                          isHover ? 'bg-[#E8F5EC]/70' : 'hover:bg-[#F6F9F6]'
                        }`}
                      >
                        <div className="w-full flex-1 flex items-end justify-center gap-1 pb-1">
                          <div
                            className="w-3 sm:w-4 rounded-t-md bg-[#2E9658] transition-all duration-300"
                            style={{ height: `${incPct}%` }}
                          />
                          <div
                            className="w-3 sm:w-4 rounded-t-md bg-red-500 transition-all duration-300"
                            style={{ height: `${expPct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-neutral-800">
                          {MONTH_SHORT[point.month - 1]}
                        </span>
                        <span className="text-[10px] text-neutral-500">
                          {String(point.year).slice(-2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
            <h3 className="text-base font-bold text-neutral-900 mb-3">
              Detalhamento Mensal
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3E9E4] text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                    <th className="py-2.5 pr-3">Mês</th>
                    <th className="py-2.5 px-3 text-right">Receitas</th>
                    <th className="py-2.5 px-3 text-right">Despesas</th>
                    <th className="py-2.5 px-3 text-right">Resultado</th>
                    <th className="py-2.5 pl-3 text-right">Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3EF] text-sm">
                  {cashflow.map((row) => (
                    <tr key={row.ym} className="hover:bg-[#F6F9F6]">
                      <td className="py-2.5 pr-3 font-semibold text-neutral-900">
                        {MONTH_NAMES[row.month - 1]} / {row.year}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#1F6B43]">
                        {formatCurrency(row.income)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-red-700">
                        {formatCurrency(row.expense)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold ${
                          row.net >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                        }`}
                      >
                        {row.net > 0 ? '+' : ''}
                        {formatCurrency(row.net)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-neutral-900">
                        {formatCurrency(row.cumulative_net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ABA 2: POR CATEGORIA */}
      {activeTab === 'categories' && (
        <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Distribuição por Categoria
              </h3>
              <p className="text-xs text-neutral-600">
                Análise proporcional de {formatDateBr(dateFrom)} a {formatDateBr(dateTo)}
              </p>
            </div>
            <div className="inline-flex bg-[#F6F9F6] border border-[#E3E9E4] rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setCategoryView('expenses')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  categoryView === 'expenses'
                    ? 'bg-red-600 text-white'
                    : 'text-neutral-700 hover:text-neutral-900'
                }`}
              >
                Despesas ({report?.by_category.expenses.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setCategoryView('incomes')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  categoryView === 'incomes'
                    ? 'bg-[#2E9658] text-white'
                    : 'text-neutral-700 hover:text-neutral-900'
                }`}
              >
                Receitas ({report?.by_category.incomes.length ?? 0})
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="h-52 bg-neutral-100 rounded-xl animate-pulse" />
          ) : activeCategories.length === 0 ? (
            <div className="text-center py-10 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
              <p className="text-sm font-semibold text-neutral-900">
                Sem {categoryView === 'expenses' ? 'despesas' : 'receitas'} no período selecionado
              </p>
              <Link href="/movimentacoes" className="inline-block mt-3">
                <Button variant="secondary" size="sm">
                  Ir para Movimentações
                </Button>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-4 flex flex-col items-center">
                <CategoryDonut items={activeCategories} total={activeCategoriesTotal} />
                <p className="text-xs text-neutral-600 mt-3 text-center">
                  Total de {categoryView === 'expenses' ? 'despesas' : 'receitas'}:{' '}
                  <strong className="text-neutral-900">
                    {formatCurrency(activeCategoriesTotal)}
                  </strong>
                </p>
              </div>

              <div className="lg:col-span-8 space-y-3">
                {activeCategories.map((cat) => (
                  <div
                    key={`${cat.category_id ?? 'none'}-${cat.name}`}
                    className="p-3 rounded-xl border border-[#E3E9E4] space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full flex-shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-bold text-neutral-900 truncate">{cat.name}</span>
                        <Badge variant="default" size="sm">
                          {cat.percentage}%
                        </Badge>
                      </div>
                      <span className="font-bold text-neutral-900">
                        {formatCurrency(cat.total)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#E8EFEA] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(cat.percentage, 2))}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                    <p className="text-xs text-neutral-600">
                      {cat.count} {cat.count === 1 ? 'lançamento' : 'lançamentos'} · Realizado:{' '}
                      <strong className="text-neutral-900">{formatCurrency(cat.paid)}</strong> ·
                      Pendente:{' '}
                      <strong className="text-neutral-900">{formatCurrency(cat.pending)}</strong>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ABA 3: DRE SIMPLIFICADA */}
      {activeTab === 'dre' && (
        <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="mb-4">
            <h3 className="text-base font-bold text-neutral-900">
              Demonstrativo de Resultado do Período (DRE Simplificada)
            </h3>
            <p className="text-xs text-neutral-600">
              Visão gerencial de entradas e saídas por categoria entre {formatDateBr(dateFrom)} e{' '}
              {formatDateBr(dateTo)}
            </p>
          </div>

          {isLoading || !report ? (
            <div className="h-56 bg-neutral-100 rounded-xl animate-pulse" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-[#2E9658] text-xs uppercase text-neutral-700">
                    <th className="py-2.5 pr-3">Conta / Categoria</th>
                    <th className="py-2.5 px-3 text-right">Realizado</th>
                    <th className="py-2.5 px-3 text-right">Pendente</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 pl-3 text-right">% Grupo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF3EF]">
                  <tr className="bg-[#E8F5EC]/60 font-bold text-[#1F6B43]">
                    <td className="py-2.5 px-2" colSpan={5}>
                      (+) RECEITAS
                    </td>
                  </tr>
                  {report.by_category.incomes.length === 0 ? (
                    <tr>
                      <td className="py-2.5 pl-4 text-xs text-neutral-600" colSpan={5}>
                        Nenhuma receita registrada no período.
                      </td>
                    </tr>
                  ) : (
                    report.by_category.incomes.map((inc) => (
                      <tr key={`dre-inc-${inc.category_id ?? 'none'}`} className="hover:bg-[#F6F9F6]">
                        <td className="py-2 pl-4 pr-3 text-neutral-900 font-medium">{inc.name}</td>
                        <td className="py-2 px-3 text-right text-neutral-700">
                          {formatCurrency(inc.paid)}
                        </td>
                        <td className="py-2 px-3 text-right text-neutral-700">
                          {formatCurrency(inc.pending)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[#1F6B43]">
                          {formatCurrency(inc.total)}
                        </td>
                        <td className="py-2 pl-3 text-right text-xs text-neutral-700">
                          {inc.percentage}%
                        </td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-[#F6F9F6] font-bold text-neutral-900">
                    <td className="py-2.5 px-2">Subtotal Receitas</td>
                    <td className="py-2.5 px-3 text-right">{formatCurrency(report.kpis.paid_income)}</td>
                    <td className="py-2.5 px-3 text-right">
                      {formatCurrency(report.kpis.pending_income)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#1F6B43]">
                      {formatCurrency(report.kpis.total_income)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">100%</td>
                  </tr>

                  <tr className="bg-red-50/70 font-bold text-red-800">
                    <td className="py-2.5 px-2" colSpan={5}>
                      (-) DESPESAS
                    </td>
                  </tr>
                  {report.by_category.expenses.length === 0 ? (
                    <tr>
                      <td className="py-2.5 pl-4 text-xs text-neutral-600" colSpan={5}>
                        Nenhuma despesa registrada no período.
                      </td>
                    </tr>
                  ) : (
                    report.by_category.expenses.map((exp) => (
                      <tr key={`dre-exp-${exp.category_id ?? 'none'}`} className="hover:bg-[#F6F9F6]">
                        <td className="py-2 pl-4 pr-3 text-neutral-900 font-medium">{exp.name}</td>
                        <td className="py-2 px-3 text-right text-neutral-700">
                          {formatCurrency(exp.paid)}
                        </td>
                        <td className="py-2 px-3 text-right text-neutral-700">
                          {formatCurrency(exp.pending)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-red-700">
                          -{formatCurrency(exp.total)}
                        </td>
                        <td className="py-2 pl-3 text-right text-xs text-neutral-700">
                          {exp.percentage}%
                        </td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-[#F6F9F6] font-bold text-neutral-900">
                    <td className="py-2.5 px-2">Subtotal Despesas</td>
                    <td className="py-2.5 px-3 text-right">
                      {formatCurrency(report.kpis.paid_expense)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {formatCurrency(report.kpis.pending_expense)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-red-700">
                      -{formatCurrency(report.kpis.total_expense)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">100%</td>
                  </tr>

                  <tr className="bg-[#E8F5EC] font-bold text-base border-t-2 border-[#2E9658]">
                    <td className="py-3 px-2 text-neutral-900">
                      (=) RESULTADO LÍQUIDO DO PERÍODO
                    </td>
                    <td className="py-3 px-3 text-right text-neutral-900">
                      {formatCurrency(report.kpis.paid_income - report.kpis.paid_expense)}
                    </td>
                    <td className="py-3 px-3 text-right text-neutral-900">
                      {formatCurrency(report.kpis.pending_income - report.kpis.pending_expense)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right ${
                        report.kpis.net_result >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                      }`}
                    >
                      {report.kpis.net_result > 0 ? '+' : ''}
                      {formatCurrency(report.kpis.net_result)}
                    </td>
                    <td className="py-3 pl-3 text-right text-xs text-neutral-900">
                      Margem {report.kpis.savings_rate}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ABA 4: POR CONTA & MAIORES GASTOS */}
      {activeTab === 'accounts' && (
        <div className="space-y-5">
          <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
            <h3 className="text-base font-bold text-neutral-900 mb-3">
              Movimentação por Conta Financeira
            </h3>
            {isLoading || !report ? (
              <div className="h-40 bg-neutral-100 rounded-xl animate-pulse" />
            ) : report.by_account.length === 0 ? (
              <p className="text-sm text-neutral-600">Nenhuma conta encontrada neste contexto.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E3E9E4] text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                      <th className="py-2.5 pr-3">Conta</th>
                      <th className="py-2.5 px-3 text-right">Entradas</th>
                      <th className="py-2.5 px-3 text-right">Saídas</th>
                      <th className="py-2.5 px-3 text-right">Líquido no Período</th>
                      <th className="py-2.5 pl-3 text-right">Saldo Atual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3EF]">
                    {report.by_account.map((acc) => (
                      <tr key={acc.financial_account_id} className="hover:bg-[#F6F9F6]">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                              style={{ backgroundColor: acc.color }}
                            />
                            <span className="font-bold text-neutral-900">{acc.name}</span>
                            {acc.origin === 'open_finance' && (
                              <Badge variant="info" size="sm">
                                Open Finance
                              </Badge>
                            )}
                          </div>
                          {acc.institution && (
                            <p className="text-xs text-neutral-600 pl-4">{acc.institution}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-[#1F6B43]">
                          {formatCurrency(acc.income)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-red-700">
                          {formatCurrency(acc.expense)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-bold ${
                            acc.net >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                          }`}
                        >
                          {acc.net > 0 ? '+' : ''}
                          {formatCurrency(acc.net)}
                        </td>
                        <td className="py-3 pl-3 text-right font-bold text-neutral-900">
                          {formatCurrency(acc.current_balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
            <h3 className="text-base font-bold text-neutral-900 mb-3">
              Top 10 Maiores Despesas do Período
            </h3>
            {isLoading || !report ? (
              <div className="h-40 bg-neutral-100 rounded-xl animate-pulse" />
            ) : report.top_expenses.length === 0 ? (
              <p className="text-sm text-neutral-600">
                Nenhuma despesa registrada no período selecionado.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E3E9E4] text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                      <th className="py-2.5 pr-3">Data</th>
                      <th className="py-2.5 px-3">Descrição</th>
                      <th className="py-2.5 px-3">Categoria</th>
                      <th className="py-2.5 px-3">Conta</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 pl-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3EF]">
                    {report.top_expenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-[#F6F9F6]">
                        <td className="py-2.5 pr-3 whitespace-nowrap text-xs font-medium text-neutral-700">
                          {formatDateBr(exp.movement_date)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-neutral-900">
                              {exp.description}
                            </span>
                            {exp.installment_number && exp.total_installments && (
                              <Badge variant="default" size="sm">
                                {exp.installment_number}/{exp.total_installments}
                              </Badge>
                            )}
                          </div>
                          {exp.counterparty && (
                            <p className="text-xs text-neutral-600">{exp.counterparty}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-neutral-800">
                          {exp.category?.name || 'Sem categoria'}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-neutral-700">
                          {exp.account?.name || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge variant={exp.status === 'paid' ? 'success' : 'warning'} size="sm">
                            {exp.status === 'paid' ? 'Pago' : 'Pendente'}
                          </Badge>
                        </td>
                        <td className="py-2.5 pl-3 text-right font-bold text-red-700 whitespace-nowrap">
                          -{formatCurrency(exp.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {toast.visible && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <Toast
            variant={toast.variant}
            title={toast.title}
            description={toast.description}
            onClose={() => setToast((prev) => ({ ...prev, visible: false }))}
          />
        </div>
      )}
    </PageContainer>
  );
}

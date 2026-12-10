'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useFinancialContext } from '@/contexts/FinancialContext';
import { PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Badge } from '@/components/data-display/Badge';
import { Button } from '@/components/ui/Button';
import { DashboardApiError, getDashboardSummary } from '@/services';
import {
  DashboardCategoryBreakdown,
  DashboardMonthlyPoint,
  DashboardSummaryData,
  FinancialAccountType,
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

const MONTH_SHORT_NAMES = [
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

const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta Corrente',
  savings: 'Poupança',
  digital_wallet: 'Carteira Digital',
  cash: 'Dinheiro / Caixa',
  investment: 'Investimento',
  other: 'Outra',
};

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
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

function getDueBadgeInfo(
  movementDate: string,
  todayIso: string
): { label: string; variant: 'error' | 'warning' | 'info' | 'default' } {
  const due = new Date(`${movementDate}T00:00:00Z`);
  const today = new Date(`${todayIso}T00:00:00Z`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      label: overdueDays === 1 ? 'Atrasado há 1 dia' : `Atrasado há ${overdueDays} dias`,
      variant: 'error',
    };
  }
  if (diffDays === 0) {
    return { label: 'Vence hoje', variant: 'warning' };
  }
  if (diffDays === 1) {
    return { label: 'Vence amanhã', variant: 'warning' };
  }
  if (diffDays <= 7) {
    return { label: `Em ${diffDays} dias`, variant: 'info' };
  }
  return { label: formatDateBr(movementDate), variant: 'default' };
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function DonutChart({
  items,
  total,
}: {
  items: DashboardCategoryBreakdown[];
  total: number;
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    const top = items.slice(0, 6);
    const othersTotal = items.slice(6).reduce((acc, item) => acc + item.total, 0);
    const normalized =
      othersTotal > 0
        ? [
            ...top,
            {
              category_id: -1,
              name: 'Outras',
              color: '#94A3B8',
              total: othersTotal,
              count: items.slice(6).reduce((acc, item) => acc + item.count, 0),
              percentage: total > 0 ? Math.round((othersTotal / total) * 1000) / 10 : 0,
            },
          ]
        : top;

    return normalized.reduce<
      Array<DashboardCategoryBreakdown & { length: number; offset: number }>
    >((acc, item) => {
      const prevLength = acc.reduce((sum, seg) => sum + seg.length, 0);
      const fraction = total > 0 ? item.total / total : 0;
      const length = fraction * circumference;
      acc.push({
        ...item,
        length,
        offset: prevLength,
      });
      return acc;
    }, []);
  }, [items, total, circumference]);

  return (
    <div className="relative w-36 h-36 mx-auto flex-shrink-0">
      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="#E5ECE7"
          strokeWidth="18"
        />
        {segments.map((seg) => (
          <circle
            key={`${seg.category_id ?? 'none'}-${seg.name}`}
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth="18"
            strokeDasharray={`${Math.max(seg.length - 1, 0)} ${circumference}`}
            strokeDashoffset={-seg.offset}
            className="transition-all duration-300"
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
          Total
        </span>
        <span className="text-sm font-bold text-neutral-900 leading-tight mt-0.5">
          {formatCompactCurrency(total)}
        </span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { context, contextLabel, isHydrated } = useFinancialContext();

  const today = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth() + 1);

  const [data, setData] = useState<DashboardSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!isHydrated) return;
    setIsLoading(true);
    setFetchError(null);
    try {
      const summary = await getDashboardSummary({
        context,
        year: selectedYear,
        month: selectedMonth,
      });
      setData(summary);
    } catch (err) {
      const msg =
        err instanceof DashboardApiError
          ? err.message
          : 'Não foi possível carregar os dados do dashboard.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [context, selectedYear, selectedMonth, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    async function run() {
      setIsLoading(true);
      setFetchError(null);
      try {
        const summary = await getDashboardSummary({
          context,
          year: selectedYear,
          month: selectedMonth,
        });
        if (!cancelled) {
          setData(summary);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof DashboardApiError
              ? err.message
              : 'Não foi possível carregar os dados do dashboard.';
          setFetchError(msg);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [context, selectedYear, selectedMonth, isHydrated]);

  const handleStepMonth = (delta: number) => {
    const totalMonths = selectedYear * 12 + (selectedMonth - 1) + delta;
    setSelectedYear(Math.floor(totalMonths / 12));
    setSelectedMonth((totalMonths % 12) + 1);
  };

  const handleResetCurrentMonth = () => {
    const now = new Date();
    setSelectedYear(now.getFullYear());
    setSelectedMonth(now.getMonth() + 1);
  };

  const isCurrentMonth =
    selectedYear === today.getFullYear() && selectedMonth === today.getMonth() + 1;

  const periodLabel = `${MONTH_NAMES[selectedMonth - 1]} de ${selectedYear}`;

  const kpis = data?.kpis;
  const incomeDelta = kpis
    ? computeDeltaPercent(kpis.month_income_total, kpis.prev_month_income_total)
    : null;
  const expenseDelta = kpis
    ? computeDeltaPercent(kpis.month_expense_total, kpis.prev_month_expense_total)
    : null;

  const monthlySeries: DashboardMonthlyPoint[] = useMemo(
    () => data?.monthly_series ?? [],
    [data]
  );

  const chartMax = useMemo(() => {
    const peak = monthlySeries.reduce(
      (max, item) => Math.max(max, item.income, item.expense),
      0
    );
    return peak > 0 ? peak * 1.12 : 1000;
  }, [monthlySeries]);

  const focusedMonthPoint = useMemo(() => {
    if (monthlySeries.length === 0) return null;
    if (hoveredYm) {
      const found = monthlySeries.find((m) => m.ym === hoveredYm);
      if (found) return found;
    }
    return monthlySeries[monthlySeries.length - 1];
  }, [monthlySeries, hoveredYm]);

  const hasOverdue =
    (kpis?.overdue_payable_count ?? 0) > 0 || (kpis?.overdue_receivable_count ?? 0) > 0;

  return (
    <PageContainer>
      <PageHeader
        title="Dashboard"
        description={`Olá, ${user?.name || 'Usuário'}! Visão consolidada em tempo real do contexto ${contextLabel}.`}
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'personal' ? 'success' : 'default'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-white border border-[#E3E9E4] rounded-xl p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                aria-label="Mês anterior"
                className="p-1.5 rounded-lg text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                </svg>
              </button>
              <span className="px-3 text-xs sm:text-sm font-semibold text-neutral-900 min-w-[140px] text-center">
                {periodLabel}
              </span>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                aria-label="Próximo mês"
                className="p-1.5 rounded-lg text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </button>
            </div>

            {!isCurrentMonth && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleResetCurrentMonth}
                className="border-[#E3E9E4]"
              >
                Mês atual
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={loadDashboard}
              disabled={isLoading}
              className="border-[#E3E9E4]"
            >
              Atualizar
            </Button>

            <Link href="/movimentacoes">
              <Button
                variant="primary"
                size="sm"
                className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
              >
                + Nova Movimentação
              </Button>
            </Link>
          </div>
        }
      />

      {/* Erro de carregamento */}
      {fetchError && (
        <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-red-900">Erro ao carregar o Dashboard</p>
              <p className="text-xs text-red-800 mt-0.5">{fetchError}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={loadDashboard}>
              Tentar novamente
            </Button>
          </div>
        </Card>
      )}

      {/* Alerta de contas vencidas */}
      {!isLoading && hasOverdue && kpis && (
        <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-red-100 text-red-700 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-red-900">
                  Você possui compromissos vencidos em aberto
                </p>
                <p className="text-xs text-red-800 mt-0.5">
                  {kpis.overdue_payable_count > 0 && (
                    <span>
                      <strong>{kpis.overdue_payable_count}</strong>{' '}
                      {kpis.overdue_payable_count === 1 ? 'conta a pagar' : 'contas a pagar'}{' '}
                      ({formatCurrency(kpis.overdue_payable_total)})
                    </span>
                  )}
                  {kpis.overdue_payable_count > 0 && kpis.overdue_receivable_count > 0 && ' e '}
                  {kpis.overdue_receivable_count > 0 && (
                    <span>
                      <strong>{kpis.overdue_receivable_count}</strong>{' '}
                      {kpis.overdue_receivable_count === 1 ? 'recebimento atrasado' : 'recebimentos atrasados'}{' '}
                      ({formatCurrency(kpis.overdue_receivable_total)})
                    </span>
                  )}
                  .
                </p>
              </div>
            </div>
            <Link href="/contas-a-pagar-receber" className="flex-shrink-0">
              <Button variant="secondary" size="sm" className="border-red-300 text-red-900 hover:bg-red-100">
                Regularizar agora
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {/* 4 KPIs Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Saldo Geral */}
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Saldo Geral
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E8F5EC] flex items-center justify-center text-[#1F6B43]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" />
              </svg>
            </span>
          </div>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded-md animate-pulse my-1" />
          ) : (
            <p
              className={`text-2xl font-bold tracking-tight ${
                (kpis?.total_balance ?? 0) < 0 ? 'text-red-700' : 'text-neutral-900'
              }`}
            >
              {formatCurrency(kpis?.total_balance ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1.5">
            {isLoading
              ? 'Calculando saldos...'
              : `${kpis?.active_accounts_count ?? 0} ${
                  (kpis?.active_accounts_count ?? 0) === 1 ? 'conta ativa' : 'contas ativas'
                }${
                  (kpis?.connected_accounts_count ?? 0) > 0
                    ? ` · ${kpis?.connected_accounts_count} Open Finance`
                    : ''
                }`}
          </p>
        </Card>

        {/* KPI 2: Receitas do Mês */}
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Receitas do Mês
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E8F5EC] flex items-center justify-center text-[#2E9658]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18" />
              </svg>
            </span>
          </div>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded-md animate-pulse my-1" />
          ) : (
            <p className="text-2xl font-bold text-[#1F6B43] tracking-tight">
              {formatCurrency(kpis?.month_income_total ?? 0)}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 mt-1.5 text-xs text-neutral-600">
            <span>
              Recebido: <strong className="text-neutral-900">{formatCurrency(kpis?.month_income_paid ?? 0)}</strong>
            </span>
            {!isLoading && incomeDelta !== null && (
              <span
                className={`font-semibold ${
                  incomeDelta >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                }`}
              >
                {incomeDelta >= 0 ? `+${incomeDelta}%` : `${incomeDelta}%`}
              </span>
            )}
          </div>
        </Card>

        {/* KPI 3: Despesas do Mês */}
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Despesas do Mês
            </span>
            <span className="w-8 h-8 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5 12 21m0 0-7.5-7.5M12 21V3" />
              </svg>
            </span>
          </div>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded-md animate-pulse my-1" />
          ) : (
            <p className="text-2xl font-bold text-red-700 tracking-tight">
              {formatCurrency(kpis?.month_expense_total ?? 0)}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 mt-1.5 text-xs text-neutral-600">
            <span>
              Pago: <strong className="text-neutral-900">{formatCurrency(kpis?.month_expense_paid ?? 0)}</strong>
            </span>
            {!isLoading && expenseDelta !== null && (
              <span
                className={`font-semibold ${
                  expenseDelta <= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                }`}
              >
                {expenseDelta >= 0 ? `+${expenseDelta}%` : `${expenseDelta}%`}
              </span>
            )}
          </div>
        </Card>

        {/* KPI 4: Resultado do Mês */}
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Resultado do Mês
            </span>
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                (kpis?.month_net ?? 0) >= 0
                  ? 'bg-[#E8F5EC] text-[#1F6B43]'
                  : 'bg-red-50 text-red-600'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
              </svg>
            </span>
          </div>
          {isLoading ? (
            <div className="h-7 w-32 bg-neutral-200 rounded-md animate-pulse my-1" />
          ) : (
            <p
              className={`text-2xl font-bold tracking-tight ${
                (kpis?.month_net ?? 0) >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
              }`}
            >
              {(kpis?.month_net ?? 0) > 0 ? '+' : ''}
              {formatCurrency(kpis?.month_net ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1.5">
            Realizado:{' '}
            <strong className="text-neutral-900">
              {formatCurrency(kpis?.month_paid_net ?? 0)}
            </strong>
          </p>
        </Card>
      </div>

      {/* Linha Analítica: Fluxo de 6 Meses + Despesas por Categoria */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Fluxo Mensal (Últimos 6 Meses) */}
        <Card
          padding="lg"
          className="lg:col-span-7 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col justify-between"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Fluxo Mensal (Últimos 6 Meses)
              </h3>
              <p className="text-xs text-neutral-600">
                Comparativo de receitas e despesas até {periodLabel}. Clique em um mês para navegar.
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

          {/* Barra de destaque do mês em foco */}
          {focusedMonthPoint && !isLoading && (
            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] mb-4 text-xs">
              <div>
                <p className="text-neutral-600 font-medium">
                  {MONTH_NAMES[focusedMonthPoint.month - 1]}/{focusedMonthPoint.year}
                </p>
                <p className="text-sm font-bold text-neutral-900 mt-0.5">
                  Saldo:{' '}
                  <span
                    className={
                      focusedMonthPoint.net >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                    }
                  >
                    {formatCurrency(focusedMonthPoint.net)}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-neutral-600 font-medium">Receitas</p>
                <p className="text-sm font-bold text-[#1F6B43] mt-0.5">
                  {formatCurrency(focusedMonthPoint.income)}
                </p>
              </div>
              <div>
                <p className="text-neutral-600 font-medium">Despesas</p>
                <p className="text-sm font-bold text-red-700 mt-0.5">
                  {formatCurrency(focusedMonthPoint.expense)}
                </p>
              </div>
            </div>
          )}

          {/* Gráfico de Barras Agrupadas */}
          {isLoading ? (
            <div className="h-52 bg-neutral-100 rounded-xl animate-pulse" />
          ) : (
            <div className="relative pt-2">
              <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-52 border-b border-[#E3E9E4] pb-2">
                {monthlySeries.map((point) => {
                  const incomePct = Math.max(
                    point.income > 0 ? 4 : 0,
                    Math.round((point.income / chartMax) * 100)
                  );
                  const expensePct = Math.max(
                    point.expense > 0 ? 4 : 0,
                    Math.round((point.expense / chartMax) * 100)
                  );
                  const isSelected =
                    point.year === selectedYear && point.month === selectedMonth;
                  const isHovered = hoveredYm === point.ym;

                  return (
                    <button
                      key={point.ym}
                      type="button"
                      onMouseEnter={() => setHoveredYm(point.ym)}
                      onMouseLeave={() => setHoveredYm(null)}
                      onFocus={() => setHoveredYm(point.ym)}
                      onClick={() => {
                        setSelectedYear(point.year);
                        setSelectedMonth(point.month);
                      }}
                      className={`group flex flex-col items-center h-full justify-end rounded-xl px-1 pt-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#E8F5EC]/70'
                          : isHovered
                          ? 'bg-[#F6F9F6]'
                          : 'hover:bg-[#F6F9F6]'
                      }`}
                      title={`${MONTH_NAMES[point.month - 1]}/${point.year}: Receitas ${formatCurrency(
                        point.income
                      )} | Despesas ${formatCurrency(point.expense)}`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1.5 sm:gap-2 pb-1">
                        <div
                          className="w-3.5 sm:w-5 rounded-t-md bg-[#2E9658] group-hover:bg-[#1F6B43] transition-all duration-300"
                          style={{ height: `${incomePct}%` }}
                        />
                        <div
                          className="w-3.5 sm:w-5 rounded-t-md bg-red-500 group-hover:bg-red-600 transition-all duration-300"
                          style={{ height: `${expensePct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[11px] sm:text-xs font-semibold mt-1 ${
                          isSelected ? 'text-[#1F6B43]' : 'text-neutral-700'
                        }`}
                      >
                        {MONTH_SHORT_NAMES[point.month - 1]}
                      </span>
                      <span className="text-[10px] text-neutral-500 leading-none mb-0.5">
                        {String(point.year).slice(-2)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between text-[11px] text-neutral-600 mt-2">
                <span>Escala máxima: {formatCompactCurrency(chartMax)}</span>
                <span>Valores incluem lançamentos pagos e previstos do mês</span>
              </div>
            </div>
          )}
        </Card>

        {/* Despesas por Categoria */}
        <Card
          padding="lg"
          className="lg:col-span-5 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Despesas por Categoria
              </h3>
              <p className="text-xs text-neutral-600">
                Distribuição em {periodLabel}
              </p>
            </div>
            <Link
              href="/categorias"
              className="text-xs font-semibold text-[#1F6B43] hover:underline"
            >
              Gerenciar
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-3 flex-1">
              <div className="w-36 h-36 rounded-full bg-neutral-100 mx-auto animate-pulse" />
              <div className="h-4 bg-neutral-100 rounded animate-pulse" />
              <div className="h-4 bg-neutral-100 rounded animate-pulse" />
              <div className="h-4 bg-neutral-100 rounded animate-pulse" />
            </div>
          ) : !data || data.expenses_by_category.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
              <p className="text-sm font-semibold text-neutral-900">
                Sem despesas registradas neste mês
              </p>
              <p className="text-xs text-neutral-600 mt-1 max-w-xs">
                Quando você lançar despesas em {periodLabel}, a divisão por categoria aparecerá aqui.
              </p>
              <Link href="/movimentacoes" className="mt-3">
                <Button variant="secondary" size="sm">
                  Lançar despesa
                </Button>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-4 flex-1">
              <DonutChart
                items={data.expenses_by_category}
                total={data.kpis.month_expense_total}
              />

              <div className="space-y-2.5 overflow-y-auto max-h-52 pr-1">
                {data.expenses_by_category.slice(0, 6).map((cat) => (
                  <div key={`${cat.category_id ?? 'none'}-${cat.name}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-semibold text-neutral-900 truncate">
                          {cat.name}
                        </span>
                        <span className="text-neutral-600 flex-shrink-0">
                          ({cat.percentage}%)
                        </span>
                      </div>
                      <span className="font-bold text-neutral-900 flex-shrink-0">
                        {formatCurrency(cat.total)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#E8EFEA] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(cat.percentage, 2))}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Linha Operacional: Contas Financeiras + Próximos Vencimentos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Minhas Contas */}
        <Card
          padding="lg"
          className="lg:col-span-5 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Contas Financeiras
              </h3>
              <p className="text-xs text-neutral-600">
                Saldos atualizados no contexto {contextLabel}
              </p>
            </div>
            <Link
              href="/contas"
              className="text-xs font-semibold text-[#1F6B43] hover:underline"
            >
              Ver todas
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-neutral-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : !data || data.accounts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
              <p className="text-sm font-semibold text-neutral-900">
                Nenhuma conta cadastrada
              </p>
              <p className="text-xs text-neutral-600 mt-1">
                Cadastre uma conta manual ou conecte via Open Finance para acompanhar seu saldo.
              </p>
              <Link href="/contas" className="mt-3">
                <Button variant="primary" size="sm" className="!bg-[#2E9658] hover:!bg-[#1F6B43]">
                  Cadastrar conta
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.accounts.slice(0, 6).map((account) => (
                <Link
                  key={account.id}
                  href="/contas"
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#E3E9E4] hover:border-[#2E9658] hover:bg-[#F6F9F6] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3 h-8 rounded-full flex-shrink-0"
                      style={{ backgroundColor: account.color || '#2E9658' }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-neutral-900 truncate">
                          {account.name}
                        </p>
                        {account.origin === 'open_finance' && (
                          <Badge variant="info" size="sm">
                            Open Finance
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-neutral-600 truncate">
                        {ACCOUNT_TYPE_LABELS[account.type]}
                        {account.institution ? ` · ${account.institution}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p
                      className={`text-sm font-bold ${
                        account.current_balance < 0 ? 'text-red-700' : 'text-neutral-900'
                      }`}
                    >
                      {formatCurrency(account.current_balance)}
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      {account.origin === 'open_finance' ? 'Saldo bancário' : 'Saldo atual'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Próximos Vencimentos */}
        <Card
          padding="lg"
          className="lg:col-span-7 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Próximos Vencimentos
              </h3>
              <p className="text-xs text-neutral-600">
                Contas a pagar e receber em aberto ordenadas por vencimento
              </p>
            </div>
            <Link
              href="/contas-a-pagar-receber"
              className="text-xs font-semibold text-[#1F6B43] hover:underline"
            >
              Abrir agenda
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-neutral-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : !data || data.upcoming_bills.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
              <p className="text-sm font-semibold text-neutral-900">
                Tudo em dia por aqui!
              </p>
              <p className="text-xs text-neutral-600 mt-1">
                Não há contas pendentes de pagamento ou recebimento no contexto {contextLabel}.
              </p>
              <Link href="/contas-a-pagar-receber" className="mt-3">
                <Button variant="secondary" size="sm">
                  Agendar conta
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.upcoming_bills.map((bill) => {
                const dueInfo = getDueBadgeInfo(bill.movement_date, data.period.today);
                const isExpense = bill.type === 'expense';

                return (
                  <Link
                    key={bill.id}
                    href="/contas-a-pagar-receber"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-[#E3E9E4] hover:border-[#2E9658] hover:bg-[#F6F9F6] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-neutral-900 truncate">
                          {bill.description}
                        </span>
                        {bill.installment_number && bill.total_installments && (
                          <Badge variant="default" size="sm">
                            {bill.installment_number}/{bill.total_installments}
                          </Badge>
                        )}
                        <Badge variant={dueInfo.variant} size="sm">
                          {dueInfo.label}
                        </Badge>
                      </div>
                      <p className="text-xs text-neutral-600 mt-0.5 truncate">
                        {isExpense ? 'A pagar' : 'A receber'}
                        {bill.counterparty ? ` · ${bill.counterparty}` : ''}
                        {bill.account?.name ? ` · ${bill.account.name}` : ''}
                      </p>
                    </div>
                    <div className="sm:text-right flex-shrink-0">
                      <p
                        className={`text-sm font-bold ${
                          isExpense ? 'text-red-700' : 'text-[#1F6B43]'
                        }`}
                      >
                        {isExpense ? '-' : '+'}
                        {formatCurrency(bill.amount)}
                      </p>
                      <p className="text-[11px] text-neutral-600">
                        Venc. {formatDateBr(bill.movement_date)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Últimas Movimentações */}
      <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-neutral-900">
              Últimas Movimentações
            </h3>
            <p className="text-xs text-neutral-600">
              Lançamentos mais recentes do contexto {contextLabel}
            </p>
          </div>
          <Link
            href="/movimentacoes"
            className="text-xs font-semibold text-[#1F6B43] hover:underline"
          >
            Ver extrato completo
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-neutral-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : !data || data.recent_movements.length === 0 ? (
          <div className="text-center py-8 px-4 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
            <p className="text-sm font-semibold text-neutral-900">
              Nenhuma movimentação registrada ainda
            </p>
            <p className="text-xs text-neutral-600 mt-1">
              Comece registrando suas receitas ou despesas parceladas para acompanhar o fluxo.
            </p>
            <Link href="/movimentacoes" className="inline-block mt-3">
              <Button variant="primary" size="sm" className="!bg-[#2E9658] hover:!bg-[#1F6B43]">
                Criar primeiro lançamento
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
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
              <tbody className="divide-y divide-[#EEF3EF] text-sm">
                {data.recent_movements.map((mov) => {
                  const isIncome = mov.type === 'income';
                  return (
                    <tr key={mov.id} className="hover:bg-[#F6F9F6] transition-colors">
                      <td className="py-3 pr-3 whitespace-nowrap text-xs font-medium text-neutral-700">
                        {formatDateBr(mov.movement_date)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-neutral-900">
                            {mov.description}
                          </span>
                          {mov.installment_number && mov.total_installments && (
                            <Badge variant="default" size="sm">
                              {mov.installment_number}/{mov.total_installments}
                            </Badge>
                          )}
                        </div>
                        {mov.counterparty && (
                          <p className="text-xs text-neutral-600">{mov.counterparty}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {mov.category ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-800">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: mov.category.color || '#64748B' }}
                            />
                            {mov.category.name}
                          </span>
                        ) : (
                          <span className="text-xs text-neutral-500">Sem categoria</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs text-neutral-700">
                        {mov.account?.name || '-'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <Badge variant={mov.status === 'paid' ? 'success' : 'warning'} size="sm">
                          {mov.status === 'paid'
                            ? isIncome
                              ? 'Recebido'
                              : 'Pago'
                            : 'Pendente'}
                        </Badge>
                      </td>
                      <td
                        className={`py-3 pl-3 whitespace-nowrap text-right font-bold ${
                          isIncome ? 'text-[#1F6B43]' : 'text-red-700'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatCurrency(mov.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageContainer>
  );
}

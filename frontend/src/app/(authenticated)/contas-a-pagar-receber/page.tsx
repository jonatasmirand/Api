'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useFinancialContext } from '@/contexts/FinancialContext';
import { ContextSwitcher, PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Badge } from '@/components/data-display/Badge';
import { CurrencyDisplay } from '@/components/data-display/CurrencyDisplay';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/forms/Input';
import { Select } from '@/components/forms/Select';
import { Modal } from '@/components/overlays/Modal';
import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { Toast } from '@/components/feedback/Toast';
import { listFinancialAccounts } from '@/services/financialAccounts';
import { listCategories } from '@/services/categories';
import {
  createFinancialMovement,
  deleteFinancialMovement,
  FinancialMovementsApiError,
  listFinancialMovements,
  updateFinancialMovement,
  updateFinancialMovementStatus,
} from '@/services/financialMovements';
import {
  Category,
  FinancialAccount,
  FinancialMovement,
  FinancialMovementsSummary,
  InstallmentValueMode,
  MovementDeleteScope,
  MovementDueFilter,
  MovementType,
  SelectOption,
} from '@/types';

type TypeTab = 'all' | MovementType;
type ScheduleFilter = 'pending_all' | 'overdue' | 'due_today' | 'upcoming' | 'paid' | 'all';
type PeriodMode = 'month' | 'all';

interface ScheduleFormState {
  type: MovementType;
  financial_account_id: string;
  category_id: string;
  description: string;
  counterparty: string;
  amount: string;
  movement_date: string;
  notes: string;
  total_installments: string;
  installment_value_mode: InstallmentValueMode;
}

const INSTALLMENT_PRESETS = [1, 2, 3, 6, 10, 12];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonthRange(year: number, monthIndex: number): { dateFrom: string; dateTo: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    dateFrom: fmt(new Date(year, monthIndex, 1)),
    dateTo: fmt(new Date(year, monthIndex + 1, 0)),
  };
}

function formatMonthLabel(year: number, monthIndex: number): string {
  const label = new Date(year, monthIndex, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function addMonthsClampedIso(isoDate: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = parseInt(yStr, 10);
  const monthIdx = parseInt(mStr, 10) - 1;
  const day = parseInt(dStr, 10);
  if (Number.isNaN(year) || Number.isNaN(monthIdx) || Number.isNaN(day)) return isoDate;

  const totalMonths = year * 12 + monthIdx + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = totalMonths % 12;
  const daysInMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(day, daysInMonth);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function parseBrazilianCurrency(input: string): number | null {
  const cleaned = input.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}

function formatNumberToInput(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatBrl(val: number): string {
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const datePart = isoDate.includes('T') ? isoDate.split('T')[0] : isoDate;
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

function getDueBadgeInfo(
  movement: FinancialMovement,
  todayIso: string
): { label: string; className: string } {
  if (movement.status === 'paid') {
    return {
      label: movement.paid_at ? `Quitada em ${formatDateBr(movement.paid_at)}` : 'Quitada',
      className: 'bg-[#E8F5EC] text-[#1F6B43] border border-[#2E9658]/25',
    };
  }
  if (movement.status === 'canceled') {
    return {
      label: 'Cancelada',
      className: 'bg-neutral-100 text-neutral-600 border border-neutral-200',
    };
  }

  const dueDate = new Date(`${movement.movement_date}T00:00:00`);
  const today = new Date(`${todayIso}T00:00:00`);
  const diffDays = Math.round((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      label: `Atrasada há ${overdueDays} ${overdueDays === 1 ? 'dia' : 'dias'}`,
      className: 'bg-red-50 text-red-700 border border-red-200 font-semibold',
    };
  }
  if (diffDays === 0) {
    return {
      label: 'Vence hoje',
      className: 'bg-amber-50 text-amber-800 border border-amber-300 font-semibold',
    };
  }
  if (diffDays <= 7) {
    return {
      label: `Vence em ${diffDays} ${diffDays === 1 ? 'dia' : 'dias'}`,
      className: 'bg-amber-50/70 text-amber-800 border border-amber-200',
    };
  }
  return {
    label: `Vence em ${diffDays} dias`,
    className: 'bg-neutral-100 text-neutral-700 border border-neutral-200',
  };
}

export default function ContasPagarReceberPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();
  const todayIso = useMemo(() => getTodayIso(), []);

  // Contas e categorias do contexto
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Compromissos listados
  const [items, setItems] = useState<FinancialMovement[]>([]);
  const [summary, setSummary] = useState<FinancialMovementsSummary>({
    total_income: 0,
    total_expense: 0,
    net_balance: 0,
    pending_income: 0,
    pending_expense: 0,
    pending_income_count: 0,
    pending_expense_count: 0,
    overdue_payable_total: 0,
    overdue_payable_count: 0,
    overdue_receivable_total: 0,
    overdue_receivable_count: 0,
    count: 0,
  });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 15;

  // Navegação e filtros
  const nowRef = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState(nowRef.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(nowRef.getMonth());
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [typeTab, setTypeTab] = useState<TypeTab>('all');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('pending_all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Modais
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FinancialMovement | null>(null);
  const [settleItem, setSettleItem] = useState<FinancialMovement | null>(null);
  const [settleAccountId, setSettleAccountId] = useState<string>('');
  const [isSettling, setIsSettling] = useState(false);

  const [deleteItem, setDeleteItem] = useState<FinancialMovement | null>(null);
  const [deleteScope, setDeleteScope] = useState<MovementDeleteScope>('single');
  const [isDeleting, setIsDeleting] = useState(false);

  const [form, setForm] = useState<ScheduleFormState>({
    type: 'expense',
    financial_account_id: '',
    category_id: '',
    description: '',
    counterparty: '',
    amount: '',
    movement_date: todayIso,
    notes: '',
    total_installments: '1',
    installment_value_mode: 'per_installment',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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

  // Reset limpo ao trocar contexto Pessoal / Empresarial
  const [prevContext, setPrevContext] = useState(context);
  if (prevContext !== context) {
    setPrevContext(context);
    setPage(1);
    setAccountFilter('all');
    setIsFormOpen(false);
    setEditingItem(null);
    setSettleItem(null);
    setDeleteItem(null);
  }

  const handleStepMonth = (delta: number) => {
    const next = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(next.getFullYear());
    setSelectedMonth(next.getMonth());
    setPeriodMode('month');
    setPage(1);
  };

  const effectiveDates = useMemo<{ dateFrom?: string; dateTo?: string }>(() => {
    // Quando o usuário escolhe "Em atraso", busca atrasadas em qualquer data anterior a hoje
    if (scheduleFilter === 'overdue' || periodMode === 'all') {
      return {};
    }
    return getMonthRange(selectedYear, selectedMonth);
  }, [periodMode, selectedYear, selectedMonth, scheduleFilter]);

  const fetchScheduleData = useCallback(async () => {
    let statusParam: 'pending' | 'paid' | undefined;
    let dueFilterParam: MovementDueFilter | undefined;

    if (scheduleFilter === 'pending_all') {
      statusParam = 'pending';
    } else if (
      scheduleFilter === 'overdue' ||
      scheduleFilter === 'due_today' ||
      scheduleFilter === 'upcoming' ||
      scheduleFilter === 'paid'
    ) {
      dueFilterParam = scheduleFilter;
    }

    return listFinancialMovements({
      context,
      type: typeTab === 'all' ? undefined : typeTab,
      status: statusParam,
      dueFilter: dueFilterParam,
      sort: 'due_asc',
      financialAccountId: accountFilter === 'all' ? undefined : Number(accountFilter),
      dateFrom: effectiveDates.dateFrom,
      dateTo: effectiveDates.dateTo,
      search: searchQuery || undefined,
      page,
      limit,
    });
  }, [
    context,
    typeTab,
    scheduleFilter,
    accountFilter,
    effectiveDates.dateFrom,
    effectiveDates.dateTo,
    searchQuery,
    page,
  ]);

  const loadSchedule = useCallback(async () => {
    if (!isHydrated) return;
    setIsLoading(true);
    setFetchError(null);
    try {
      const response = await fetchScheduleData();
      setItems(response.data || []);
      setSummary(response.summary);
      setTotal(response.pagination?.total || 0);
      setPages(response.pagination?.pages || 1);
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError
          ? err.message
          : 'Não foi possível carregar contas a pagar e receber.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [fetchScheduleData, isHydrated]);

  // Carrega contas e categorias ativas do contexto
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const loadRefs = async () => {
      try {
        const [accRes, catRes] = await Promise.all([
          listFinancialAccounts({ context, status: 'active', limit: 100 }),
          listCategories({ context, status: 'active', limit: 100 }),
        ]);
        if (!cancelled) {
          setAccounts(accRes.data || []);
          setCategories(catRes.data || []);
        }
      } catch {
        if (!cancelled) {
          setAccounts([]);
          setCategories([]);
        }
      }
    };

    loadRefs();
    return () => {
      cancelled = true;
    };
  }, [context, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const run = async () => {
      try {
        const response = await fetchScheduleData();
        if (cancelled) return;
        setFetchError(null);
        setItems(response.data || []);
        setSummary(response.summary);
        setTotal(response.pagination?.total || 0);
        setPages(response.pagination?.pages || 1);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof FinancialMovementsApiError
            ? err.message
            : 'Não foi possível carregar contas a pagar e receber.';
        setFetchError(msg);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [fetchScheduleData, isHydrated]);

  const accountOptions: SelectOption[] = useMemo(
    () =>
      accounts.map((a) => ({
        value: String(a.id),
        label: a.institution ? `${a.name} (${a.institution})` : a.name,
      })),
    [accounts]
  );

  const formCategoryOptions: SelectOption[] = useMemo(
    () =>
      categories
        .filter((c) => c.type === form.type)
        .map((c) => ({ value: String(c.id), label: c.name })),
    [categories, form.type]
  );

  const installmentPreview = useMemo(() => {
    if (editingItem || form.type !== 'expense') return null;
    const count = parseInt(form.total_installments, 10);
    if (!Number.isInteger(count) || count <= 1 || count > 120) return null;

    const parsedAmount = parseBrazilianCurrency(form.amount);
    if (parsedAmount === null || parsedAmount <= 0 || !form.movement_date) return null;

    const perInstallment =
      form.installment_value_mode === 'total'
        ? Math.round((parsedAmount / count) * 100) / 100
        : parsedAmount;
    const totalValue =
      form.installment_value_mode === 'total'
        ? parsedAmount
        : Math.round(parsedAmount * count * 100) / 100;
    const lastDate = addMonthsClampedIso(form.movement_date, count - 1);

    return {
      count,
      perInstallment,
      totalValue,
      firstDate: formatDateBr(form.movement_date),
      lastDate: formatDateBr(lastDate),
    };
  }, [
    editingItem,
    form.type,
    form.total_installments,
    form.amount,
    form.installment_value_mode,
    form.movement_date,
  ]);

  const handleOpenCreate = (defaultType: MovementType = 'expense') => {
    setEditingItem(null);
    setForm({
      type: defaultType,
      financial_account_id: accounts[0] ? String(accounts[0].id) : '',
      category_id: '',
      description: '',
      counterparty: '',
      amount: '',
      movement_date: todayIso,
      notes: '',
      total_installments: '1',
      installment_value_mode: 'per_installment',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item: FinancialMovement) => {
    setEditingItem(item);
    setForm({
      type: item.type,
      financial_account_id: String(item.financial_account_id),
      category_id: item.category_id ? String(item.category_id) : '',
      description: item.description,
      counterparty: item.counterparty || '',
      amount: formatNumberToInput(item.amount),
      movement_date: item.movement_date,
      notes: item.notes || '',
      total_installments: String(item.total_installments || 1),
      installment_value_mode: 'per_installment',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFormError(null);

    if (!form.financial_account_id) {
      setFormError('Selecione a conta financeira prevista.');
      return;
    }

    const description = form.description.trim();
    if (description.length < 2 || description.length > 150) {
      setFormError('A descrição deve ter entre 2 e 150 caracteres.');
      return;
    }

    const amount = parseBrazilianCurrency(form.amount);
    if (amount === null || amount <= 0) {
      setFormError('Informe um valor válido maior que zero.');
      return;
    }

    if (!form.movement_date) {
      setFormError('Informe a data de vencimento.');
      return;
    }

    const parsedInstallments =
      !editingItem && form.type === 'expense'
        ? parseInt(form.total_installments || '1', 10)
        : 1;

    if (!Number.isInteger(parsedInstallments) || parsedInstallments < 1 || parsedInstallments > 120) {
      setFormError('A quantidade de parcelas deve estar entre 1 e 120.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingItem) {
        await updateFinancialMovement(
          editingItem.id,
          {
            financial_account_id: Number(form.financial_account_id),
            category_id: form.category_id ? Number(form.category_id) : null,
            type: form.type,
            description,
            counterparty: form.counterparty.trim() || null,
            amount,
            movement_date: form.movement_date,
            notes: form.notes.trim() || null,
          },
          context
        );
        showToast('Compromisso atualizado!', `"${description}" foi salvo.`);
      } else {
        const result = await createFinancialMovement({
          financial_account_id: Number(form.financial_account_id),
          category_id: form.category_id ? Number(form.category_id) : null,
          context,
          type: form.type,
          description,
          counterparty: form.counterparty.trim() || null,
          amount,
          movement_date: form.movement_date,
          status: 'pending',
          notes: form.notes.trim() || null,
          ...(parsedInstallments > 1
            ? {
                total_installments: parsedInstallments,
                installment_value_mode: form.installment_value_mode,
              }
            : {}),
        });

        if ((result.total_installments || 1) > 1) {
          showToast(
            `${result.total_installments} parcelas agendadas!`,
            `"${description}" programada mensalmente até a quitação.`
          );
        } else {
          showToast(
            form.type === 'income' ? 'Recebimento agendado!' : 'Conta a pagar agendada!',
            `"${description}" prevista para ${formatDateBr(form.movement_date)}.`
          );
        }
      }

      setIsFormOpen(false);
      setPage(1);
      await loadSchedule();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao salvar compromisso.';
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  // Modal de Quitação (Dar baixa)
  const handleOpenSettle = (item: FinancialMovement) => {
    setSettleItem(item);
    setSettleAccountId(String(item.financial_account_id));
  };

  const handleConfirmSettle = async () => {
    if (!settleItem) return;
    setIsSettling(true);
    try {
      const nextStatus = settleItem.status === 'paid' ? 'pending' : 'paid';
      await updateFinancialMovementStatus(
        settleItem.id,
        nextStatus,
        context,
        nextStatus === 'paid' && settleAccountId ? Number(settleAccountId) : undefined
      );
      setSettleItem(null);
      showToast(
        nextStatus === 'paid'
          ? settleItem.type === 'income'
            ? 'Recebimento confirmado!'
            : 'Conta quitada com sucesso!'
          : 'Baixa estornada',
        `"${settleItem.description}" atualizada em Contas e Movimentações.`
      );
      await loadSchedule();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao atualizar quitação.';
      showToast('Erro', msg, 'error');
    } finally {
      setIsSettling(false);
    }
  };

  // Exclusão
  const handleOpenDelete = (item: FinancialMovement) => {
    setDeleteItem(item);
    setDeleteScope('single');
  };

  const handleConfirmDelete = async () => {
    if (!deleteItem) return;
    setIsDeleting(true);
    try {
      const res = await deleteFinancialMovement(deleteItem.id, context, deleteScope);
      setDeleteItem(null);
      showToast(
        (res.deleted_count || 1) > 1
          ? `${res.deleted_count} parcelas excluídas`
          : 'Compromisso excluído',
        `"${deleteItem.description}" removido.`
      );
      await loadSchedule();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao excluir compromisso.';
      showToast('Erro ao excluir', msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const totalOverdueCount =
    (summary.overdue_payable_count || 0) + (summary.overdue_receivable_count || 0);
  const projectedBalance =
    Math.round(((summary.pending_income || 0) - (summary.pending_expense || 0)) * 100) / 100;

  const isDeleteInstallment = Boolean(
    deleteItem?.installment_group_id &&
      deleteItem?.total_installments &&
      deleteItem.total_installments > 1
  );

  return (
    <PageContainer>
      {toast.visible && (
        <div className="fixed top-5 right-5 z-50">
          <Toast
            variant={toast.variant}
            title={toast.title}
            description={toast.description}
            onClose={() => setToast((prev) => ({ ...prev, visible: false }))}
          />
        </div>
      )}

      <PageHeader
        title="Contas a Pagar e Receber"
        description="Acompanhe vencimentos, parcelas mensais pendentes, atrasos e dê baixa com 1 clique."
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'business' ? 'default' : 'success'}
        breadcrumbs={[
          { label: 'Painel', href: '/dashboard' },
          { label: 'Contas a Pagar e Receber' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ContextSwitcher className="sm:hidden" />
            <Button
              variant="secondary"
              size="md"
              onClick={() => handleOpenCreate('income')}
              className="border-[#E3E9E4] bg-white text-[#1F6B43]"
            >
              + A Receber
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => handleOpenCreate('expense')}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43] shadow-sm flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span>Agendar Conta</span>
            </Button>
          </div>
        }
      />

      {/* Alerta de Contas em Atraso */}
      {!isLoading && totalOverdueCount > 0 && scheduleFilter !== 'overdue' && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-bold text-red-900">
                Você possui {totalOverdueCount}{' '}
                {totalOverdueCount === 1 ? 'conta em atraso' : 'contas em atraso'} no contexto{' '}
                {contextLabel}
              </p>
              <p className="text-xs text-red-700">
                {(summary.overdue_payable_count || 0) > 0 &&
                  `A pagar vencidas: ${formatBrl(summary.overdue_payable_total || 0)} (${summary.overdue_payable_count})`}
                {(summary.overdue_payable_count || 0) > 0 &&
                  (summary.overdue_receivable_count || 0) > 0 &&
                  ' • '}
                {(summary.overdue_receivable_count || 0) > 0 &&
                  `A receber atrasadas: ${formatBrl(summary.overdue_receivable_total || 0)} (${summary.overdue_receivable_count})`}
              </p>
            </div>
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setScheduleFilter('overdue');
              setTypeTab('all');
              setPage(1);
            }}
          >
            Ver atrasadas
          </Button>
        </div>
      )}

      {/* Aviso sem contas ativas */}
      {!isLoading && accounts.length === 0 && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-amber-900">
            Cadastre pelo menos uma conta financeira no contexto <strong>{contextLabel}</strong>{' '}
            para agendar contas a pagar e receber.
          </p>
          <Link href="/contas">
            <Button variant="secondary" size="sm" className="bg-white border-amber-300">
              Ir para Contas
            </Button>
          </Link>
        </div>
      )}

      {/* 4 Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            A Pagar (Pendentes)
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="130px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.pending_expense || 0}
                size="lg"
                className="text-2xl font-bold text-red-600"
              />
            )}
          </div>
          <span className="text-xs text-neutral-500">
            {summary.pending_expense_count || 0}{' '}
            {(summary.pending_expense_count || 0) === 1 ? 'conta pendente' : 'contas pendentes'}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            A Receber (Pendentes)
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="130px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.pending_income || 0}
                size="lg"
                className="text-2xl font-bold text-[#1F6B43]"
              />
            )}
          </div>
          <span className="text-xs text-neutral-500">
            {summary.pending_income_count || 0}{' '}
            {(summary.pending_income_count || 0) === 1 ? 'previsão' : 'previsões'}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Vencidas a Pagar
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="130px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.overdue_payable_total || 0}
                size="lg"
                className={`text-2xl font-bold ${
                  (summary.overdue_payable_count || 0) > 0 ? 'text-red-700' : 'text-neutral-700'
                }`}
              />
            )}
          </div>
          <span className="text-xs text-neutral-500">
            {(summary.overdue_payable_count || 0) > 0
              ? `${summary.overdue_payable_count} em atraso (todas as datas)`
              : 'Nenhuma conta atrasada'}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Previsão Líquida
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="130px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={projectedBalance}
                size="lg"
                showSign
                className={`text-2xl font-bold ${
                  projectedBalance >= 0 ? 'text-[#1F6B43]' : 'text-red-600'
                }`}
              />
            )}
          </div>
          <span className="text-xs text-neutral-500">A receber − A pagar no período</span>
        </Card>
      </div>

      {/* Barra de Filtros e Calendário Mensal */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Navegador Mensal + Abas Pagar/Receber */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                className="p-1.5 rounded-lg text-neutral-700 hover:bg-white hover:text-[#1F6B43]"
                title="Mês anterior"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setSelectedYear(now.getFullYear());
                  setSelectedMonth(now.getMonth());
                  setPeriodMode('month');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold min-w-[130px] text-center ${
                  periodMode === 'month' && scheduleFilter !== 'overdue'
                    ? 'bg-white text-[#1F6B43] shadow-xs'
                    : 'text-neutral-600'
                }`}
              >
                {formatMonthLabel(selectedYear, selectedMonth)}
              </button>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                className="p-1.5 rounded-lg text-neutral-700 hover:bg-white hover:text-[#1F6B43]"
                title="Próximo mês"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setPeriodMode((prev) => (prev === 'month' ? 'all' : 'month'));
                setPage(1);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                periodMode === 'all'
                  ? 'bg-[#E8F5EC] text-[#1F6B43] border-[#2E9658]/30'
                  : 'bg-neutral-50 text-neutral-700 border-[#E3E9E4] hover:bg-neutral-100'
              }`}
            >
              {periodMode === 'all' ? 'Mostrando todos os meses' : 'Ver todos os meses'}
            </button>

            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'all', label: 'Todos' },
                  { value: 'expense', label: 'A Pagar' },
                  { value: 'income', label: 'A Receber' },
                ] as { value: TypeTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setTypeTab(tab.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    typeTab === tab.value
                      ? 'bg-white text-[#1F6B43] font-semibold shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Situação de Vencimento */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: 'pending_all', label: 'Pendentes' },
                { value: 'overdue', label: `Em atraso (${totalOverdueCount})` },
                { value: 'due_today', label: 'Vence hoje' },
                { value: 'upcoming', label: 'A vencer' },
                { value: 'paid', label: 'Quitados' },
                { value: 'all', label: 'Todos' },
              ] as { value: ScheduleFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => {
                  setScheduleFilter(f.value);
                  setPage(1);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  scheduleFilter === f.value
                    ? f.value === 'overdue'
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-[#2E9658] text-white border-[#2E9658]'
                    : 'bg-white text-neutral-700 border-[#E3E9E4] hover:bg-neutral-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Busca + Conta */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearchQuery(searchInput.trim());
            }}
            className="flex-1 flex items-center gap-2"
          >
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por descrição, fornecedor ou cliente..."
              className="flex-1 px-3.5 py-2 text-xs bg-neutral-50/60 border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:bg-white"
            />
            <Button type="submit" variant="secondary" size="sm" className="border-[#E3E9E4]">
              Buscar
            </Button>
          </form>

          <select
            aria-label="Filtrar por conta"
            value={accountFilter}
            onChange={(e) => {
              setAccountFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
          >
            <option value="all">Todas as contas</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={String(acc.id)}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Tabela de Compromissos */}
      <Card padding="none" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs overflow-hidden">
        {fetchError && !isLoading && (
          <div className="p-6">
            <ErrorState
              title="Erro ao carregar compromissos"
              description={fetchError}
              onRetry={loadSchedule}
            />
          </div>
        )}

        {!fetchError && isLoading && (
          <div className="p-5 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={`pr-skel-${idx}`} width="100%" height="48px" variant="rectangular" />
            ))}
          </div>
        )}

        {!fetchError && !isLoading && items.length === 0 && (
          <div className="py-12 px-4">
            <EmptyState
              title="Nenhum compromisso encontrado neste filtro"
              description={
                scheduleFilter === 'overdue'
                  ? 'Excelente! Você não tem nenhuma conta em atraso.'
                  : `Agende contas a pagar, parcelas mensais ou previsões de recebimento no contexto ${contextLabel}.`
              }
              action={
                accounts.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOpenCreate('income')}
                      className="border-[#E3E9E4]"
                    >
                      + Agendar A Receber
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenCreate('expense')}
                      className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                    >
                      + Agendar A Pagar
                    </Button>
                  </div>
                ) : (
                  <Link href="/contas">
                    <Button variant="primary" size="sm" className="!bg-[#2E9658]">
                      Cadastrar Conta Primeiro
                    </Button>
                  </Link>
                )
              }
            />
          </div>
        )}

        {!fetchError && !isLoading && items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3E9E4] bg-neutral-50/70 text-[11px] font-bold text-neutral-600 uppercase tracking-wider">
                    <th className="px-5 py-3.5">Vencimento</th>
                    <th className="px-5 py-3.5">Compromisso / Fornecedor ou Cliente</th>
                    <th className="px-5 py-3.5 hidden md:table-cell">Conta / Categoria</th>
                    <th className="px-5 py-3.5 text-right">Valor</th>
                    <th className="px-5 py-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E9E4] text-sm">
                  {items.map((item) => {
                    const isReceivable = item.type === 'income';
                    const isPaid = item.status === 'paid';
                    const isCanceled = item.status === 'canceled';
                    const dueInfo = getDueBadgeInfo(item, todayIso);
                    const hasInstallments = Boolean(
                      item.total_installments && item.total_installments > 1 && item.installment_number
                    );

                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-neutral-50/70 transition-colors ${
                          isCanceled ? 'opacity-60 line-through' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="text-xs font-bold text-neutral-900">
                            {formatDateBr(item.movement_date)}
                          </p>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] ${dueInfo.className}`}
                          >
                            {dueInfo.label}
                          </span>
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant={isReceivable ? 'success' : 'error'} size="sm">
                              {isReceivable ? 'A Receber' : 'A Pagar'}
                            </Badge>
                            <p className="font-semibold text-neutral-900 truncate max-w-[230px]">
                              {item.description}
                            </p>
                            {hasInstallments && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                Parcela {item.installment_number}/{item.total_installments}
                              </span>
                            )}
                          </div>
                          {item.counterparty && (
                            <p className="text-xs text-neutral-600 mt-1">
                              {isReceivable ? 'Cliente: ' : 'Fornecedor: '}
                              <span className="font-medium text-neutral-800">
                                {item.counterparty}
                              </span>
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-3.5 hidden md:table-cell">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-800">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.account?.color || '#2E9658' }}
                            />
                            <span className="truncate max-w-[160px]">
                              {item.account?.name || 'Conta removida'}
                            </span>
                          </div>
                          <p className="text-xs text-neutral-500 mt-0.5">
                            {item.category?.name || 'Sem categoria'}
                          </p>
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <CurrencyDisplay
                            value={isReceivable ? item.amount : -item.amount}
                            size="sm"
                            showSign
                            className={`font-bold ${
                              isCanceled
                                ? 'text-neutral-500'
                                : isReceivable
                                  ? 'text-[#1F6B43]'
                                  : 'text-red-600'
                            }`}
                          />
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {!isCanceled && (
                              <Button
                                variant={isPaid ? 'secondary' : 'primary'}
                                size="sm"
                                onClick={() => handleOpenSettle(item)}
                                className={
                                  isPaid
                                    ? 'border-[#E3E9E4] text-xs'
                                    : '!bg-[#2E9658] hover:!bg-[#1F6B43] text-xs'
                                }
                              >
                                {isPaid ? 'Estornar' : isReceivable ? 'Receber' : 'Quitar'}
                              </Button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="p-1.5 text-neutral-600 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                              title="Editar"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                              </svg>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenDelete(item)}
                              className="p-1.5 text-neutral-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Excluir"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-[#E3E9E4] bg-neutral-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-600">
              <p>
                Mostrando <strong className="text-neutral-900">{items.length}</strong> de{' '}
                <strong className="text-neutral-900">{total}</strong>{' '}
                {total === 1 ? 'compromisso' : 'compromissos'}
              </p>

              {pages > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <span className="font-medium text-neutral-800">
                    {page} / {pages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= pages}
                    onClick={() => setPage((p) => Math.min(pages, p + 1))}
                  >
                    Próxima
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Modal Agendar / Editar Conta */}
      <Modal
        open={isFormOpen}
        onClose={() => !isSaving && setIsFormOpen(false)}
        title={editingItem ? 'Editar Compromisso' : 'Agendar Conta a Pagar ou Receber'}
        description={`Contexto ${contextLabel}.`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsFormOpen(false)} disabled={isSaving}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => handleFormSubmit()}
              loading={isSaving}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              {editingItem
                ? 'Salvar Alterações'
                : installmentPreview
                  ? `Agendar ${installmentPreview.count} Parcelas`
                  : 'Agendar Compromisso'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-100 border border-[#E3E9E4]">
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, type: 'expense', category_id: '' }))}
              className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                form.type === 'expense'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Conta a Pagar
            </button>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  type: 'income',
                  category_id: '',
                  total_installments: '1',
                }))
              }
              className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                form.type === 'income'
                  ? 'bg-[#2E9658] text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Conta a Receber
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Descrição"
              required
              placeholder={
                form.type === 'expense'
                  ? 'Ex.: Aluguel, Energia, Financiamento Carro'
                  : 'Ex.: Fatura Cliente, Consultoria, Salário'
              }
              value={form.description}
              onChange={(val) => setForm((p) => ({ ...p, description: val }))}
            />

            <Input
              label={form.type === 'expense' ? 'Fornecedor / Credor' : 'Cliente / Pagador'}
              placeholder="Opcional (ex.: ENEL, Empresa X)"
              value={form.counterparty}
              onChange={(val) => setForm((p) => ({ ...p, counterparty: val }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={
                !editingItem &&
                form.type === 'expense' &&
                Number(form.total_installments) > 1
                  ? form.installment_value_mode === 'total'
                    ? 'Valor total (R$)'
                    : 'Valor de cada parcela (R$)'
                  : 'Valor (R$)'
              }
              required
              placeholder="0,00"
              value={form.amount}
              onChange={(val) => setForm((p) => ({ ...p, amount: val }))}
            />

            <div>
              <label
                htmlFor="schedule-due-date"
                className="block text-sm font-medium text-neutral-800 mb-1"
              >
                {!editingItem &&
                form.type === 'expense' &&
                Number(form.total_installments) > 1
                  ? '1º Vencimento'
                  : 'Data de vencimento'}{' '}
                <span className="text-error-500">*</span>
              </label>
              <input
                id="schedule-due-date"
                type="date"
                required
                value={form.movement_date}
                onChange={(e) => setForm((p) => ({ ...p, movement_date: e.target.value }))}
                className="w-full px-4 py-2 text-base border border-neutral-300 rounded-lg text-neutral-900 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500"
              />
            </div>
          </div>

          {!editingItem && form.type === 'expense' && (
            <div className="p-3.5 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#202522] uppercase tracking-wider">
                  Parcelas / Repetição Mensal
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {INSTALLMENT_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, total_installments: String(n) }))}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                        Number(form.total_installments) === n
                          ? 'bg-[#2E9658] text-white'
                          : 'bg-white border border-[#E3E9E4] text-neutral-700 hover:text-[#1F6B43]'
                      }`}
                    >
                      {n === 1 ? 'Única' : `${n}x`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-installments"
                    className="block text-xs font-medium text-neutral-700 mb-1"
                  >
                    Nº de parcelas mensais (1 a 120)
                  </label>
                  <input
                    id="schedule-installments"
                    type="number"
                    min={1}
                    max={120}
                    value={form.total_installments}
                    onChange={(e) => setForm((p) => ({ ...p, total_installments: e.target.value }))}
                    className="w-full px-3 py-1.5 text-sm border border-neutral-300 rounded-lg bg-white text-neutral-900"
                  />
                </div>

                {Number(form.total_installments) > 1 && (
                  <div>
                    <label
                      htmlFor="schedule-value-mode"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      O valor informado acima é:
                    </label>
                    <select
                      id="schedule-value-mode"
                      value={form.installment_value_mode}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          installment_value_mode: e.target.value as InstallmentValueMode,
                        }))
                      }
                      className="w-full px-3 py-1.5 text-sm border border-neutral-300 rounded-lg bg-white text-neutral-900"
                    >
                      <option value="per_installment">Valor de cada parcela</option>
                      <option value="total">Valor total (dividir igualmente)</option>
                    </select>
                  </div>
                )}
              </div>

              {installmentPreview && (
                <div className="p-2.5 rounded-lg bg-white border border-[#2E9658]/25 text-xs text-neutral-800">
                  Serão agendadas <strong>{installmentPreview.count} contas mensais</strong> de{' '}
                  <strong className="text-[#1F6B43]">
                    {formatBrl(installmentPreview.perInstallment)}
                  </strong>{' '}
                  (Total: <strong>{formatBrl(installmentPreview.totalValue)}</strong>), vencendo de{' '}
                  <strong>{installmentPreview.firstDate}</strong> até{' '}
                  <strong>{installmentPreview.lastDate}</strong>.
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="schedule-account"
              label="Conta financeira"
              required
              placeholder="Selecione a conta"
              value={form.financial_account_id}
              onChange={(val) => setForm((p) => ({ ...p, financial_account_id: val }))}
              options={accountOptions}
            />

            <Select
              id="schedule-category"
              label="Categoria (opcional)"
              placeholder="Sem categoria"
              value={form.category_id}
              onChange={(val) => setForm((p) => ({ ...p, category_id: val }))}
              options={formCategoryOptions}
            />
          </div>

          <div>
            <label
              htmlFor="schedule-notes"
              className="block text-sm font-medium text-neutral-800 mb-1"
            >
              Observações (opcional)
            </label>
            <textarea
              id="schedule-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Código de barras, número da nota fiscal ou lembrete..."
              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      {/* Modal de Quitação / Estorno */}
      <Modal
        open={Boolean(settleItem)}
        onClose={() => !isSettling && setSettleItem(null)}
        title={
          settleItem?.status === 'paid'
            ? 'Estornar baixa?'
            : settleItem?.type === 'income'
              ? 'Confirmar recebimento'
              : 'Quitar conta a pagar'
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSettleItem(null)} disabled={isSettling}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={handleConfirmSettle}
              loading={isSettling}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              {settleItem?.status === 'paid'
                ? 'Voltar para Pendente'
                : settleItem?.type === 'income'
                  ? 'Confirmar Recebimento'
                  : 'Confirmar Pagamento'}
            </Button>
          </>
        }
      >
        {settleItem && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4]">
              <p className="text-sm font-bold text-neutral-900">
                {settleItem.description}
                {settleItem.total_installments && settleItem.total_installments > 1
                  ? ` (Parcela ${settleItem.installment_number}/${settleItem.total_installments})`
                  : ''}
              </p>
              <p className="text-xs text-neutral-600 mt-0.5">
                Vencimento: {formatDateBr(settleItem.movement_date)}
              </p>
              <CurrencyDisplay
                value={settleItem.type === 'income' ? settleItem.amount : -settleItem.amount}
                size="lg"
                showSign
                className={`mt-2 block font-bold ${
                  settleItem.type === 'income' ? 'text-[#1F6B43]' : 'text-red-600'
                }`}
              />
            </div>

            {settleItem.status !== 'paid' && (
              <Select
                id="settle-account"
                label={
                  settleItem.type === 'income'
                    ? 'Conta que recebeu o valor'
                    : 'Conta utilizada para pagar'
                }
                value={settleAccountId}
                onChange={(val) => setSettleAccountId(val)}
                options={accountOptions}
              />
            )}
          </div>
        )}
      </Modal>

      {/* Confirmação de Exclusão (com escopo para parcelas) */}
      <ConfirmDialog
        open={Boolean(deleteItem)}
        onClose={() => setDeleteItem(null)}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title={isDeleteInstallment ? 'Excluir conta parcelada?' : 'Excluir compromisso?'}
        description={
          deleteItem
            ? isDeleteInstallment
              ? `Escolha o que deseja excluir em "${deleteItem.description}" (Parcela ${deleteItem.installment_number}/${deleteItem.total_installments}):`
              : `Tem certeza que deseja excluir "${deleteItem.description}"?`
            : 'Deseja excluir este compromisso?'
        }
        confirmText="Excluir"
        loading={isDeleting}
      >
        {isDeleteInstallment && deleteItem && (
          <div className="space-y-2 mt-2">
            {(
              [
                {
                  value: 'single',
                  label: `Apenas esta parcela (${deleteItem.installment_number}/${deleteItem.total_installments})`,
                },
                {
                  value: 'upcoming',
                  label: `Esta e todas as próximas parcelas (da ${deleteItem.installment_number} até a ${deleteItem.total_installments})`,
                },
                {
                  value: 'all',
                  label: `Todo o parcelamento (todas as ${deleteItem.total_installments} parcelas)`,
                },
              ] as { value: MovementDeleteScope; label: string }[]
            ).map((opt) => (
              <label
                key={opt.value}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                  deleteScope === opt.value
                    ? 'border-red-400 bg-red-50/70 text-neutral-900 font-medium'
                    : 'border-neutral-200 bg-white text-neutral-700'
                }`}
              >
                <input
                  type="radio"
                  name="pr-delete-scope"
                  value={opt.value}
                  checked={deleteScope === opt.value}
                  onChange={() => setDeleteScope(opt.value)}
                  className="mt-0.5 accent-red-600"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

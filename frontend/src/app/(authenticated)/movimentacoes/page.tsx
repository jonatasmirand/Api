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
  MovementStatus,
  MovementType,
  SelectOption,
} from '@/types';

type TypeFilter = 'all' | MovementType;
type StatusFilter = 'all' | MovementStatus;
type PeriodPreset = 'month' | 'last_30_days' | 'all' | 'custom';

interface MovementFormState {
  type: MovementType;
  financial_account_id: string;
  category_id: string;
  description: string;
  amount: string;
  movement_date: string;
  status: 'paid' | 'pending';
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
  const start = new Date(year, monthIndex, 1);
  const end = new Date(year, monthIndex + 1, 0);
  return { dateFrom: fmt(start), dateTo: fmt(end) };
}

function formatMonthLabel(year: number, monthIndex: number): string {
  const date = new Date(year, monthIndex, 1);
  const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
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

function formatDateBr(isoDate?: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

const STATUS_LABELS: Record<MovementStatus, { label: string; variant: 'success' | 'warning' | 'default' }> = {
  paid: { label: 'Pago', variant: 'success' },
  pending: { label: 'Pendente', variant: 'warning' },
  canceled: { label: 'Cancelado', variant: 'default' },
};

export default function MovimentacoesPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();

  // Dados auxiliares (contas e categorias do contexto)
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Listagem de movimentações
  const [movements, setMovements] = useState<FinancialMovement[]>([]);
  const [summary, setSummary] = useState<FinancialMovementsSummary>({
    total_income: 0,
    total_expense: 0,
    net_balance: 0,
    pending_income: 0,
    pending_expense: 0,
    count: 0,
  });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 15;

  // Navegação mensal e filtros
  const nowRef = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState(nowRef.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(nowRef.getMonth());
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('month');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Modais
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMovement, setEditingMovement] = useState<FinancialMovement | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<FinancialMovement | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteScope, setDeleteScope] = useState<MovementDeleteScope>('single');

  const [form, setForm] = useState<MovementFormState>({
    type: 'expense',
    financial_account_id: '',
    category_id: '',
    description: '',
    amount: '',
    movement_date: getTodayIso(),
    status: 'paid',
    notes: '',
    total_installments: '1',
    installment_value_mode: 'per_installment',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);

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

  // Reset limpo ao trocar contexto
  const [prevContext, setPrevContext] = useState(context);
  if (prevContext !== context) {
    setPrevContext(context);
    setPage(1);
    setAccountFilter('all');
    setCategoryFilter('all');
    setIsFormOpen(false);
    setIsDeleteOpen(false);
    setEditingMovement(null);
    setSelectedMovement(null);
  }

  const handleStepMonth = (delta: number) => {
    const next = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(next.getFullYear());
    setSelectedMonth(next.getMonth());
    setPeriodPreset('month');
    setPage(1);
  };

  const effectiveDates = useMemo(() => {
    if (periodPreset === 'month') {
      return getMonthRange(selectedYear, selectedMonth);
    }
    if (periodPreset === 'last_30_days') {
      const end = new Date();
      const start = new Date(end);
      start.setDate(start.getDate() - 30);
      const pad = (n: number) => String(n).padStart(2, '0');
      const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      return { dateFrom: fmt(start), dateTo: fmt(end) };
    }
    if (periodPreset === 'custom') {
      return {
        dateFrom: customDateFrom || undefined,
        dateTo: customDateTo || undefined,
      };
    }
    return {};
  }, [periodPreset, selectedYear, selectedMonth, customDateFrom, customDateTo]);

  const fetchMovementsData = useCallback(async () => {
    return listFinancialMovements({
      context,
      type: typeFilter === 'all' ? undefined : typeFilter,
      status: statusFilter === 'all' ? undefined : statusFilter,
      financialAccountId: accountFilter === 'all' ? undefined : Number(accountFilter),
      categoryId: categoryFilter === 'all' ? undefined : Number(categoryFilter),
      dateFrom: effectiveDates.dateFrom,
      dateTo: effectiveDates.dateTo,
      search: searchQuery || undefined,
      page,
      limit,
    });
  }, [
    context,
    typeFilter,
    statusFilter,
    accountFilter,
    categoryFilter,
    effectiveDates.dateFrom,
    effectiveDates.dateTo,
    searchQuery,
    page,
  ]);

  const loadMovements = useCallback(async () => {
    if (!isHydrated) return;
    setIsLoading(true);
    setFetchError(null);
    try {
      const response = await fetchMovementsData();
      setMovements(response.data || []);
      setSummary(
        response.summary || {
          total_income: 0,
          total_expense: 0,
          net_balance: 0,
          pending_income: 0,
          pending_expense: 0,
          count: 0,
        }
      );
      setTotal(response.pagination?.total || 0);
      setPages(response.pagination?.pages || 1);
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError
          ? err.message
          : 'Erro ao carregar movimentações financeiras.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [fetchMovementsData, isHydrated]);

  // Carrega contas ativas e categorias ativas do contexto selecionado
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

  // Carrega movimentações
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const run = async () => {
      try {
        const response = await fetchMovementsData();
        if (cancelled) return;
        setFetchError(null);
        setMovements(response.data || []);
        setSummary(
          response.summary || {
            total_income: 0,
            total_expense: 0,
            net_balance: 0,
            pending_income: 0,
            pending_expense: 0,
            count: 0,
          }
        );
        setTotal(response.pagination?.total || 0);
        setPages(response.pagination?.pages || 1);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof FinancialMovementsApiError
            ? err.message
            : 'Erro ao carregar movimentações financeiras.';
        setFetchError(msg);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [fetchMovementsData, isHydrated]);

  const formCategoryOptions: SelectOption[] = useMemo(() => {
    return categories
      .filter((c) => c.type === form.type)
      .map((c) => ({ value: String(c.id), label: c.name }));
  }, [categories, form.type]);

  const accountOptions: SelectOption[] = useMemo(
    () =>
      accounts.map((a) => ({
        value: String(a.id),
        label: a.institution ? `${a.name} (${a.institution})` : a.name,
      })),
    [accounts]
  );

  // Pré-visualização em tempo real do parcelamento mensal
  const installmentPreview = useMemo(() => {
    if (editingMovement || form.type !== 'expense') return null;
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
    editingMovement,
    form.type,
    form.total_installments,
    form.amount,
    form.installment_value_mode,
    form.movement_date,
  ]);

  const handleOpenCreate = (defaultType: MovementType = 'expense') => {
    setEditingMovement(null);
    setForm({
      type: defaultType,
      financial_account_id: accounts[0] ? String(accounts[0].id) : '',
      category_id: '',
      description: '',
      amount: '',
      movement_date: getTodayIso(),
      status: 'paid',
      notes: '',
      total_installments: '1',
      installment_value_mode: 'per_installment',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (mov: FinancialMovement) => {
    setEditingMovement(mov);
    setForm({
      type: mov.type,
      financial_account_id: String(mov.financial_account_id),
      category_id: mov.category_id ? String(mov.category_id) : '',
      description: mov.description,
      amount: formatNumberToInput(mov.amount),
      movement_date: mov.movement_date,
      status: mov.status === 'pending' ? 'pending' : 'paid',
      notes: mov.notes || '',
      total_installments: String(mov.total_installments || 1),
      installment_value_mode: 'per_installment',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFormError(null);

    if (!form.financial_account_id) {
      setFormError('Selecione uma conta financeira.');
      return;
    }

    const description = form.description.trim();
    if (description.length < 2 || description.length > 150) {
      setFormError('A descrição deve ter entre 2 e 150 caracteres.');
      return;
    }

    const amount = parseBrazilianCurrency(form.amount);
    if (amount === null || amount <= 0) {
      setFormError('Informe um valor válido maior que zero (ex.: 120,50).');
      return;
    }

    if (!form.movement_date) {
      setFormError('Informe a data do lançamento.');
      return;
    }

    const parsedInstallments =
      !editingMovement && form.type === 'expense'
        ? parseInt(form.total_installments || '1', 10)
        : 1;

    if (!Number.isInteger(parsedInstallments) || parsedInstallments < 1 || parsedInstallments > 120) {
      setFormError('A quantidade de parcelas deve estar entre 1 e 120.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingMovement) {
        await updateFinancialMovement(
          editingMovement.id,
          {
            financial_account_id: Number(form.financial_account_id),
            category_id: form.category_id ? Number(form.category_id) : null,
            type: form.type,
            description,
            amount,
            movement_date: form.movement_date,
            status: form.status,
            notes: form.notes.trim() || null,
          },
          context
        );
        showToast('Lançamento atualizado!', `"${description}" foi salvo.`);
      } else {
        const result = await createFinancialMovement({
          financial_account_id: Number(form.financial_account_id),
          category_id: form.category_id ? Number(form.category_id) : null,
          context,
          type: form.type,
          description,
          amount,
          movement_date: form.movement_date,
          status: form.status,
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
            `Despesa parcelada em ${result.total_installments}x criada!`,
            `"${description}" foi programada mensalmente até a quitação.`
          );
        } else {
          showToast(
            form.type === 'income' ? 'Receita registrada!' : 'Despesa registrada!',
            `"${description}" adicionada ao contexto ${contextLabel}.`
          );
        }
      }

      setIsFormOpen(false);
      setPage(1);
      await loadMovements();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao salvar lançamento.';
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePaid = async (mov: FinancialMovement) => {
    const nextStatus: MovementStatus = mov.status === 'paid' ? 'pending' : 'paid';
    setUpdatingStatusId(mov.id);
    try {
      await updateFinancialMovementStatus(mov.id, nextStatus, context);
      const label =
        mov.total_installments && mov.installment_number
          ? `${mov.description} (${mov.installment_number}/${mov.total_installments})`
          : mov.description;
      showToast(
        nextStatus === 'paid' ? 'Marcado como Pago' : 'Marcado como Pendente',
        `"${label}" atualizado.`
      );
      await loadMovements();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao atualizar status.';
      showToast('Erro', msg, 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleOpenDelete = (mov: FinancialMovement) => {
    setSelectedMovement(mov);
    setDeleteScope('single');
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!selectedMovement) return;
    setIsDeleting(true);
    try {
      const res = await deleteFinancialMovement(selectedMovement.id, context, deleteScope);
      setIsDeleteOpen(false);
      showToast(
        (res.deleted_count || 1) > 1
          ? `${res.deleted_count} parcelas excluídas`
          : 'Lançamento excluído',
        `"${selectedMovement.description}" atualizado com sucesso.`
      );
      await loadMovements();
    } catch (err) {
      const msg =
        err instanceof FinancialMovementsApiError ? err.message : 'Erro ao excluir lançamento.';
      showToast('Erro ao excluir', msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportCsv = () => {
    if (movements.length === 0) {
      showToast('Nada para exportar', 'Não há lançamentos na listagem atual.', 'info');
      return;
    }

    const header = ['Data', 'Tipo', 'Descrição', 'Parcela', 'Conta', 'Categoria', 'Status', 'Valor (R$)'];
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;

    const rows = movements.map((m) => [
      formatDateBr(m.movement_date),
      m.type === 'income' ? 'Receita' : 'Despesa',
      m.description,
      m.total_installments && m.installment_number
        ? `${m.installment_number}/${m.total_installments}`
        : 'À vista',
      m.account?.name || '',
      m.category?.name || 'Sem categoria',
      STATUS_LABELS[m.status]?.label || m.status,
      (m.type === 'expense' ? -m.amount : m.amount).toFixed(2).replace('.', ','),
    ]);

    const csv =
      '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fingestao-movimentacoes-${context}-${getTodayIso()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const hasFilters =
    typeFilter !== 'all' ||
    statusFilter !== 'all' ||
    accountFilter !== 'all' ||
    categoryFilter !== 'all' ||
    Boolean(searchQuery);

  const isSelectedInstallment = Boolean(
    selectedMovement?.installment_group_id &&
      selectedMovement?.total_installments &&
      selectedMovement.total_installments > 1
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
        title="Receitas e Despesas"
        description="Registre entradas, saídas à vista e despesas parceladas mensais até a quitação."
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'business' ? 'default' : 'success'}
        breadcrumbs={[
          { label: 'Painel', href: '/dashboard' },
          { label: 'Receitas e Despesas' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ContextSwitcher className="sm:hidden" />
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportCsv}
              className="border-[#E3E9E4] bg-white"
            >
              Exportar CSV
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
              <span>Novo Lançamento</span>
            </Button>
          </div>
        }
      />

      {!isLoading && accounts.length === 0 && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-amber-900">
            Você ainda não possui contas financeiras ativas no contexto{' '}
            <strong>{contextLabel}</strong>. Cadastre ou conecte uma conta antes de registrar
            lançamentos.
          </p>
          <Link href="/contas">
            <Button variant="secondary" size="sm" className="bg-white border-amber-300">
              Ir para Contas
            </Button>
          </Link>
        </div>
      )}

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Receitas (Pagas)
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="140px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.total_income}
                size="lg"
                className="text-2xl font-bold text-[#1F6B43]"
              />
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            {summary.pending_income > 0
              ? `+ ${formatBrl(summary.pending_income)} pendente`
              : 'Sem receitas pendentes no filtro'}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Despesas (Pagas)
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="140px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.total_expense}
                size="lg"
                className="text-2xl font-bold text-red-600"
              />
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            {summary.pending_expense > 0
              ? `+ ${formatBrl(summary.pending_expense)} pendente / a vencer`
              : 'Sem despesas pendentes no filtro'}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Resultado do Período
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="140px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={summary.net_balance}
                size="lg"
                showSign
                className={`text-2xl font-bold ${
                  summary.net_balance >= 0 ? 'text-[#1F6B43]' : 'text-red-600'
                }`}
              />
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            {summary.count} {summary.count === 1 ? 'lançamento ativo' : 'lançamentos ativos'} no filtro
          </span>
        </Card>
      </div>

      {/* Barra de Navegação Mensal + Filtros */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Navegador de Mês (ideal para acompanhar parcelas mês a mês) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              <button
                type="button"
                onClick={() => handleStepMonth(-1)}
                className="p-1.5 rounded-lg text-neutral-600 hover:bg-white hover:text-[#1F6B43] transition-colors"
                title="Mês anterior"
                aria-label="Mês anterior"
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
                  setPeriodPreset('month');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold min-w-[130px] text-center transition-colors ${
                  periodPreset === 'month'
                    ? 'bg-white text-[#1F6B43] shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
                title="Clique para voltar ao mês atual"
              >
                {formatMonthLabel(selectedYear, selectedMonth)}
              </button>
              <button
                type="button"
                onClick={() => handleStepMonth(1)}
                className="p-1.5 rounded-lg text-neutral-600 hover:bg-white hover:text-[#1F6B43] transition-colors"
                title="Próximo mês (ver parcelas futuras)"
                aria-label="Próximo mês"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </button>
            </div>

            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'all', label: 'Todos' },
                  { value: 'income', label: 'Receitas' },
                  { value: 'expense', label: 'Despesas' },
                ] as { value: TypeFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setTypeFilter(tab.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    typeFilter === tab.value
                      ? 'bg-white text-[#1F6B43] font-semibold shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Demais Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Modo de período"
              value={periodPreset}
              onChange={(e) => {
                setPeriodPreset(e.target.value as PeriodPreset);
                setPage(1);
              }}
              className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              <option value="month">Por mês</option>
              <option value="last_30_days">Últimos 30 dias</option>
              <option value="all">Todo o período</option>
              <option value="custom">Personalizado</option>
            </select>

            {periodPreset === 'custom' && (
              <>
                <input
                  type="date"
                  value={customDateFrom}
                  onChange={(e) => {
                    setCustomDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="text-xs bg-neutral-50 border border-[#E3E9E4] rounded-xl px-2.5 py-2 text-neutral-700"
                />
                <span className="text-xs text-neutral-400">até</span>
                <input
                  type="date"
                  value={customDateTo}
                  onChange={(e) => {
                    setCustomDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="text-xs bg-neutral-50 border border-[#E3E9E4] rounded-xl px-2.5 py-2 text-neutral-700"
                />
              </>
            )}

            <select
              aria-label="Filtrar por conta"
              value={accountFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value);
                setPage(1);
              }}
              className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              <option value="all">Todas as contas</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={String(acc.id)}>
                  {acc.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por categoria"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              <option value="all">Todas as categorias</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              <option value="all">Todos os status</option>
              <option value="paid">Pago</option>
              <option value="pending">Pendente</option>
              <option value="canceled">Cancelado</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearchQuery(searchInput.trim());
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar por descrição ou observação (ex.: Carro, Televisão)..."
            className="flex-1 px-3.5 py-2 text-xs bg-neutral-50/60 border border-[#E3E9E4] rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:bg-white"
          />
          <Button type="submit" variant="secondary" size="sm" className="border-[#E3E9E4]">
            Buscar
          </Button>
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTypeFilter('all');
                setStatusFilter('all');
                setAccountFilter('all');
                setCategoryFilter('all');
                setSearchInput('');
                setSearchQuery('');
                setPage(1);
              }}
            >
              Limpar
            </Button>
          )}
        </form>
      </Card>

      {/* Tabela de Lançamentos */}
      <Card padding="none" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs overflow-hidden">
        {fetchError && !isLoading && (
          <div className="p-6">
            <ErrorState
              title="Erro ao carregar movimentações"
              description={fetchError}
              onRetry={loadMovements}
            />
          </div>
        )}

        {!fetchError && isLoading && (
          <div className="p-5 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={`mov-skel-${idx}`} width="100%" height="44px" variant="rectangular" />
            ))}
          </div>
        )}

        {!fetchError && !isLoading && movements.length === 0 && (
          <div className="py-12 px-4">
            <EmptyState
              title="Nenhum lançamento encontrado neste período"
              description={
                hasFilters
                  ? 'Nenhuma movimentação corresponde aos filtros selecionados.'
                  : `Registre receitas, despesas à vista ou compras parceladas mensais no contexto ${contextLabel}.`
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
                      + Nova Receita
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenCreate('expense')}
                      className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                    >
                      + Nova Despesa
                    </Button>
                  </div>
                ) : (
                  <Link href="/contas">
                    <Button variant="primary" size="sm" className="!bg-[#2E9658] hover:!bg-[#1F6B43]">
                      Cadastrar Conta Primeiro
                    </Button>
                  </Link>
                )
              }
            />
          </div>
        )}

        {!fetchError && !isLoading && movements.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3E9E4] bg-neutral-50/70 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                    <th className="px-5 py-3.5">Data</th>
                    <th className="px-5 py-3.5">Descrição / Conta</th>
                    <th className="px-5 py-3.5 hidden md:table-cell">Categoria</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Valor</th>
                    <th className="px-5 py-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E9E4] text-sm">
                  {movements.map((mov) => {
                    const isIncome = mov.type === 'income';
                    const isCanceled = mov.status === 'canceled';
                    const statusInfo = STATUS_LABELS[mov.status];
                    const hasInstallments = Boolean(
                      mov.total_installments && mov.total_installments > 1 && mov.installment_number
                    );

                    return (
                      <tr
                        key={mov.id}
                        className={`hover:bg-neutral-50/70 transition-colors ${
                          isCanceled ? 'opacity-60 line-through' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5 text-xs font-medium text-neutral-600 whitespace-nowrap">
                          {formatDateBr(mov.movement_date)}
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-[#202522] truncate max-w-[240px]">
                              {mov.description}
                            </p>
                            {hasInstallments && (
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                                title={`Parcela ${mov.installment_number} de ${mov.total_installments}`}
                              >
                                Parcela {mov.installment_number}/{mov.total_installments}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-neutral-500">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: mov.account?.color || '#2E9658' }}
                            />
                            <span className="truncate max-w-[200px]">
                              {mov.account?.name || 'Conta removida'}
                            </span>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 hidden md:table-cell whitespace-nowrap">
                          {mov.category ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 text-xs font-medium">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: mov.category.color || '#2E9658' }}
                              />
                              {mov.category.name}
                            </span>
                          ) : (
                            <span className="text-xs text-neutral-400">Sem categoria</span>
                          )}
                        </td>

                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <Badge variant={statusInfo.variant} size="sm">
                            {statusInfo.label}
                          </Badge>
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <CurrencyDisplay
                            value={isIncome ? mov.amount : -mov.amount}
                            size="sm"
                            showSign
                            className={`font-bold ${
                              isCanceled
                                ? 'text-neutral-400'
                                : isIncome
                                  ? 'text-[#1F6B43]'
                                  : 'text-red-600'
                            }`}
                          />
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {!isCanceled && (
                              <button
                                type="button"
                                disabled={updatingStatusId === mov.id}
                                onClick={() => handleTogglePaid(mov)}
                                className="p-1.5 text-neutral-400 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                                title={
                                  mov.status === 'paid'
                                    ? 'Marcar como pendente'
                                    : 'Quitar / marcar como pago'
                                }
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                </svg>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleOpenEdit(mov)}
                              className="p-1.5 text-neutral-400 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                              title="Editar lançamento"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                              </svg>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenDelete(mov)}
                              className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Excluir lançamento"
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

            <div className="px-5 py-3 border-t border-[#E3E9E4] bg-neutral-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
              <p>
                Mostrando <strong className="text-neutral-800">{movements.length}</strong> de{' '}
                <strong className="text-neutral-800">{total}</strong>{' '}
                {total === 1 ? 'lançamento' : 'lançamentos'}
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
                  <span className="font-medium text-neutral-700">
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

      {/* Modal Criar / Editar Lançamento */}
      <Modal
        open={isFormOpen}
        onClose={() => !isSaving && setIsFormOpen(false)}
        title={editingMovement ? 'Editar Lançamento' : 'Novo Lançamento'}
        description={
          editingMovement && editingMovement.total_installments && editingMovement.total_installments > 1
            ? `Editando parcela ${editingMovement.installment_number} de ${editingMovement.total_installments} • Contexto ${contextLabel}.`
            : `Contexto ${contextLabel}.`
        }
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
              {editingMovement
                ? 'Salvar Alterações'
                : installmentPreview
                  ? `Registrar ${installmentPreview.count} Parcelas`
                  : 'Registrar Lançamento'}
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

          {/* Seletor visual Receita / Despesa */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-100 border border-[#E3E9E4]">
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
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              + Receita
            </button>
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, type: 'expense', category_id: '' }))}
              className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                form.type === 'expense'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              − Despesa
            </button>
          </div>

          <Input
            label="Descrição"
            required
            placeholder="Ex.: Carro, Televisão, Supermercado, Aluguel"
            value={form.description}
            onChange={(val) => setForm((p) => ({ ...p, description: val }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label={
                !editingMovement &&
                form.type === 'expense' &&
                Number(form.total_installments) > 1
                  ? form.installment_value_mode === 'total'
                    ? 'Valor total da compra (R$)'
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
                htmlFor="movement-date"
                className="block text-sm font-medium text-neutral-700 mb-1"
              >
                {!editingMovement &&
                form.type === 'expense' &&
                Number(form.total_installments) > 1
                  ? 'Data da 1ª parcela'
                  : 'Data'}{' '}
                <span className="text-error-500">*</span>
              </label>
              <input
                id="movement-date"
                type="date"
                required
                value={form.movement_date}
                onChange={(e) => setForm((p) => ({ ...p, movement_date: e.target.value }))}
                className="w-full px-4 py-2 text-base border border-neutral-300 hover:border-neutral-400 rounded-lg text-neutral-900 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition-all"
              />
            </div>
          </div>

          {/* Parcelamento Mensal (Exclusivo no cadastro de Despesa) */}
          {!editingMovement && form.type === 'expense' && (
            <div className="p-3.5 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label
                  htmlFor="movement-installments"
                  className="text-xs font-bold text-[#202522] uppercase tracking-wider"
                >
                  Parcelamento Mensal
                </label>

                <div className="flex flex-wrap items-center gap-1">
                  {INSTALLMENT_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({ ...p, total_installments: String(n) }))
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        Number(form.total_installments) === n
                          ? 'bg-[#2E9658] text-white'
                          : 'bg-white border border-[#E3E9E4] text-neutral-600 hover:text-[#1F6B43]'
                      }`}
                    >
                      {n === 1 ? 'À vista' : `${n}x`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="movement-installments"
                    className="block text-xs font-medium text-neutral-600 mb-1"
                  >
                    Quantidade de parcelas (1 a 120)
                  </label>
                  <input
                    id="movement-installments"
                    type="number"
                    min={1}
                    max={120}
                    value={form.total_installments}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, total_installments: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-sm border border-neutral-300 rounded-lg bg-white text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
                  />
                </div>

                {Number(form.total_installments) > 1 && (
                  <div>
                    <label
                      htmlFor="movement-value-mode"
                      className="block text-xs font-medium text-neutral-600 mb-1"
                    >
                      O valor informado acima é:
                    </label>
                    <select
                      id="movement-value-mode"
                      value={form.installment_value_mode}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          installment_value_mode: e.target.value as InstallmentValueMode,
                        }))
                      }
                      className="w-full px-3 py-1.5 text-sm border border-neutral-300 rounded-lg bg-white text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
                    >
                      <option value="per_installment">Valor de cada parcela</option>
                      <option value="total">Valor total (dividir igualmente)</option>
                    </select>
                  </div>
                )}
              </div>

              {installmentPreview && (
                <div className="p-2.5 rounded-lg bg-white border border-[#2E9658]/25 text-xs text-neutral-700 leading-relaxed">
                  Serão geradas <strong>{installmentPreview.count} contas mensais</strong> de{' '}
                  <strong className="text-[#1F6B43]">
                    {formatBrl(installmentPreview.perInstallment)}
                  </strong>{' '}
                  (Total: <strong>{formatBrl(installmentPreview.totalValue)}</strong>), de{' '}
                  <strong>{installmentPreview.firstDate}</strong> até{' '}
                  <strong>{installmentPreview.lastDate}</strong>. A 1ª parcela segue a situação
                  escolhida abaixo e as demais ficam como <strong>Pendente</strong> até a quitação.
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="movement-account"
              label="Conta financeira"
              required
              placeholder="Selecione a conta"
              value={form.financial_account_id}
              onChange={(val) => setForm((p) => ({ ...p, financial_account_id: val }))}
              options={accountOptions}
            />

            <Select
              id="movement-category"
              label="Categoria (opcional)"
              placeholder="Sem categoria"
              value={form.category_id}
              onChange={(val) => setForm((p) => ({ ...p, category_id: val }))}
              options={formCategoryOptions}
            />
          </div>

          <Select
            id="movement-status"
            label={
              !editingMovement &&
              form.type === 'expense' &&
              Number(form.total_installments) > 1
                ? 'Situação da 1ª parcela'
                : 'Situação'
            }
            value={form.status}
            onChange={(val) => setForm((p) => ({ ...p, status: val as 'paid' | 'pending' }))}
            options={[
              { value: 'paid', label: form.type === 'income' ? 'Recebido (Pago)' : 'Pago' },
              { value: 'pending', label: 'Pendente' },
            ]}
          />

          <div>
            <label
              htmlFor="movement-notes"
              className="block text-sm font-medium text-neutral-700 mb-1"
            >
              Observações (opcional)
            </label>
            <textarea
              id="movement-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Detalhes adicionais..."
              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title={isSelectedInstallment ? 'Excluir despesa parcelada?' : 'Excluir lançamento?'}
        description={
          selectedMovement
            ? isSelectedInstallment
              ? `Escolha o que deseja excluir em "${selectedMovement.description}" (Parcela ${selectedMovement.installment_number}/${selectedMovement.total_installments}):`
              : `Tem certeza que deseja excluir "${selectedMovement.description}"? Esta ação não pode ser desfeita.`
            : 'Tem certeza que deseja excluir este lançamento?'
        }
        confirmText="Excluir"
        loading={isDeleting}
      >
        {isSelectedInstallment && selectedMovement && (
          <div className="space-y-2 mt-2">
            {(
              [
                {
                  value: 'single',
                  label: `Apenas esta parcela (${selectedMovement.installment_number}/${selectedMovement.total_installments})`,
                },
                {
                  value: 'upcoming',
                  label: `Esta e todas as próximas parcelas (da ${selectedMovement.installment_number} até a ${selectedMovement.total_installments})`,
                },
                {
                  value: 'all',
                  label: `Todo o parcelamento (todas as ${selectedMovement.total_installments} parcelas)`,
                },
              ] as { value: MovementDeleteScope; label: string }[]
            ).map((opt) => (
              <label
                key={opt.value}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                  deleteScope === opt.value
                    ? 'border-red-400 bg-red-50/70 text-neutral-900 font-medium'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'
                }`}
              >
                <input
                  type="radio"
                  name="delete-scope"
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

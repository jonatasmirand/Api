'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useFinancialContext } from '@/contexts/FinancialContext';
import { PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Badge } from '@/components/data-display/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/forms/Input';
import { Select } from '@/components/forms/Select';
import { Modal } from '@/components/overlays/Modal';
import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { Toast } from '@/components/feedback/Toast';
import { listCategories } from '@/services/categories';
import {
  contributeFinancialGoal,
  copyPreviousMonthBudgets,
  createBudget,
  createFinancialGoal,
  deleteBudget,
  deleteFinancialGoal,
  getPlanningForecast,
  getPlanningOverview,
  PlanningApiError,
  updateBudget,
  updateFinancialGoal,
} from '@/services/planning';
import {
  BudgetItem,
  Category,
  FinancialGoalItem,
  FinancialGoalStatus,
  PlanningForecastData,
  PlanningForecastMonthPoint,
  PlanningOverviewData,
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

const GOAL_COLORS = [
  '#2E9658',
  '#1F6B43',
  '#0D9488',
  '#2563EB',
  '#7C3AED',
  '#EA580C',
  '#D97706',
  '#DC2626',
];

type PlanningTab = 'budgets' | 'goals' | 'forecast' | 'reserve';
type GoalFilter = 'all' | FinancialGoalStatus;

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

function formatDateBr(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

function parseMonetaryInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s/g, '');
  if (!cleaned) return NaN;
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  return Number(cleaned);
}

function formatYmLabel(ym?: string | null): string {
  if (!ym) return '-';
  const [yStr, mStr] = ym.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES[m - 1]}/${y}`;
}

function computeTargetDateAfterMonths(monthsNeeded: number): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + monthsNeeded, now.getDate());
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PlanejamentoPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();

  const today = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth() + 1);
  const [activeTab, setActiveTab] = useState<PlanningTab>('budgets');
  const [goalFilter, setGoalFilter] = useState<GoalFilter>('all');

  const [overview, setOverview] = useState<PlanningOverviewData | null>(null);
  const [expenseCategories, setExpenseCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isCopying, setIsCopying] = useState<boolean>(false);

  // Projeção Futura e Reserva de Emergência
  const [forecastMonths, setForecastMonths] = useState<3 | 6 | 12>(6);
  const [forecast, setForecast] = useState<PlanningForecastData | null>(null);
  const [isForecastLoading, setIsForecastLoading] = useState<boolean>(true);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [hoveredForecastYm, setHoveredForecastYm] = useState<string | null>(null);

  const [reserveCostOverride, setReserveCostOverride] = useState<string | null>(null);
  const [reserveMonthsTarget, setReserveMonthsTarget] = useState<number>(6);
  const [reserveSavedOverride, setReserveSavedOverride] = useState<string | null>(null);
  const [reserveMonthlyContrib, setReserveMonthlyContrib] = useState<string>('');
  const [isSavingReserveGoal, setIsSavingReserveGoal] = useState<boolean>(false);

  // Modal de Orçamento
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState<boolean>(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [budgetCategoryId, setBudgetCategoryId] = useState<string>('');
  const [budgetAmount, setBudgetAmount] = useState<string>('');
  const [budgetNotes, setBudgetNotes] = useState<string>('');
  const [budgetFormError, setBudgetFormError] = useState<string | null>(null);
  const [isSavingBudget, setIsSavingBudget] = useState<boolean>(false);

  // Modal de Meta
  const [isGoalModalOpen, setIsGoalModalOpen] = useState<boolean>(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoalItem | null>(null);
  const [goalName, setGoalName] = useState<string>('');
  const [goalDescription, setGoalDescription] = useState<string>('');
  const [goalTargetAmount, setGoalTargetAmount] = useState<string>('');
  const [goalCurrentAmount, setGoalCurrentAmount] = useState<string>('0');
  const [goalTargetDate, setGoalTargetDate] = useState<string>('');
  const [goalColor, setGoalColor] = useState<string>('#2E9658');
  const [goalStatus, setGoalStatus] = useState<FinancialGoalStatus>('active');
  const [goalFormError, setGoalFormError] = useState<string | null>(null);
  const [isSavingGoal, setIsSavingGoal] = useState<boolean>(false);

  // Modal de Aporte / Resgate em Meta
  const [contribGoal, setContribGoal] = useState<FinancialGoalItem | null>(null);
  const [contribMode, setContribMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [contribAmount, setContribAmount] = useState<string>('');
  const [contribError, setContribError] = useState<string | null>(null);
  const [isSavingContrib, setIsSavingContrib] = useState<boolean>(false);

  // Confirmação de Exclusão
  const [deletingTarget, setDeletingTarget] = useState<
    { type: 'budget'; item: BudgetItem } | { type: 'goal'; item: FinancialGoalItem } | null
  >(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Toast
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
    setIsBudgetModalOpen(false);
    setEditingBudget(null);
    setIsGoalModalOpen(false);
    setEditingGoal(null);
    setContribGoal(null);
    setDeletingTarget(null);
    setReserveCostOverride(null);
    setReserveSavedOverride(null);
    setReserveMonthlyContrib('');
    setHoveredForecastYm(null);
  }

  const loadAll = useCallback(async () => {
    if (!isHydrated) return;
    setIsLoading(true);
    setIsForecastLoading(true);
    setFetchError(null);
    setForecastError(null);
    try {
      const [overviewData, categoriesRes, forecastData] = await Promise.all([
        getPlanningOverview({
          context,
          year: selectedYear,
          month: selectedMonth,
        }),
        listCategories({
          context,
          type: 'expense',
          status: 'active',
          limit: 100,
        }),
        getPlanningForecast({
          context,
          months: forecastMonths,
        }),
      ]);
      setOverview(overviewData);
      setExpenseCategories(categoriesRes.data || []);
      setForecast(forecastData);
    } catch (err) {
      const msg =
        err instanceof PlanningApiError
          ? err.message
          : 'Não foi possível carregar o planejamento financeiro.';
      setFetchError(msg);
      setForecastError(msg);
    } finally {
      setIsLoading(false);
      setIsForecastLoading(false);
    }
  }, [context, selectedYear, selectedMonth, forecastMonths, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    async function run() {
      setIsLoading(true);
      setFetchError(null);
      try {
        const [overviewData, categoriesRes] = await Promise.all([
          getPlanningOverview({
            context,
            year: selectedYear,
            month: selectedMonth,
          }),
          listCategories({
            context,
            type: 'expense',
            status: 'active',
            limit: 100,
          }),
        ]);
        if (!cancelled) {
          setOverview(overviewData);
          setExpenseCategories(categoriesRes.data || []);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof PlanningApiError
              ? err.message
              : 'Não foi possível carregar o planejamento financeiro.';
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

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    async function runForecast() {
      setIsForecastLoading(true);
      setForecastError(null);
      try {
        const forecastData = await getPlanningForecast({
          context,
          months: forecastMonths,
        });
        if (!cancelled) {
          setForecast(forecastData);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof PlanningApiError
              ? err.message
              : 'Não foi possível carregar a projeção de fluxo futuro.';
          setForecastError(msg);
        }
      } finally {
        if (!cancelled) {
          setIsForecastLoading(false);
        }
      }
    }

    runForecast();
    return () => {
      cancelled = true;
    };
  }, [context, forecastMonths, isHydrated]);

  const handleStepMonth = (delta: number) => {
    const total = selectedYear * 12 + (selectedMonth - 1) + delta;
    setSelectedYear(Math.floor(total / 12));
    setSelectedMonth((total % 12) + 1);
  };

  const handleResetCurrentMonth = () => {
    const now = new Date();
    setSelectedYear(now.getFullYear());
    setSelectedMonth(now.getMonth() + 1);
  };

  const isCurrentMonth =
    selectedYear === today.getFullYear() && selectedMonth === today.getMonth() + 1;
  const periodLabel = `${MONTH_NAMES[selectedMonth - 1]} de ${selectedYear}`;

  const budgetedCategoryIds = useMemo(
    () => new Set((overview?.budgets || []).map((b) => b.category_id)),
    [overview]
  );

  const availableCategoriesForNewBudget = useMemo(
    () => expenseCategories.filter((c) => !budgetedCategoryIds.has(c.id)),
    [expenseCategories, budgetedCategoryIds]
  );

  // Abrir modal de novo orçamento
  const openNewBudgetModal = (preselectedCategoryId?: number) => {
    setEditingBudget(null);
    setBudgetCategoryId(
      preselectedCategoryId
        ? String(preselectedCategoryId)
        : availableCategoriesForNewBudget[0]
        ? String(availableCategoriesForNewBudget[0].id)
        : ''
    );
    setBudgetAmount('');
    setBudgetNotes('');
    setBudgetFormError(null);
    setIsBudgetModalOpen(true);
  };

  const openEditBudgetModal = (budget: BudgetItem) => {
    setEditingBudget(budget);
    setBudgetCategoryId(String(budget.category_id));
    setBudgetAmount(String(budget.planned_amount));
    setBudgetNotes(budget.notes || '');
    setBudgetFormError(null);
    setIsBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBudgetFormError(null);

    const parsedAmount = parseMonetaryInput(budgetAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setBudgetFormError('Informe um limite planejado válido maior que zero.');
      return;
    }

    if (!editingBudget && !budgetCategoryId) {
      setBudgetFormError('Selecione uma categoria de despesa.');
      return;
    }

    setIsSavingBudget(true);
    try {
      if (editingBudget) {
        await updateBudget(
          editingBudget.id,
          {
            planned_amount: parsedAmount,
            notes: budgetNotes.trim() || null,
          },
          context
        );
        showToast('Orçamento atualizado', 'O limite mensal foi atualizado com sucesso.');
      } else {
        await createBudget({
          context,
          category_id: Number(budgetCategoryId),
          year: selectedYear,
          month: selectedMonth,
          planned_amount: parsedAmount,
          notes: budgetNotes.trim() || null,
        });
        showToast('Orçamento definido', `Teto mensal configurado para ${periodLabel}.`);
      }

      setIsBudgetModalOpen(false);
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError ? err.message : 'Erro ao salvar orçamento.';
      setBudgetFormError(msg);
    } finally {
      setIsSavingBudget(false);
    }
  };

  const handleCopyPreviousMonth = async () => {
    setIsCopying(true);
    try {
      const res = await copyPreviousMonthBudgets({
        context,
        year: selectedYear,
        month: selectedMonth,
      });
      showToast(
        'Orçamentos copiados',
        res.message,
        res.copied_count > 0 ? 'success' : 'info'
      );
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError
          ? err.message
          : 'Não foi possível copiar o orçamento do mês anterior.';
      showToast('Atenção', msg, 'warning');
    } finally {
      setIsCopying(false);
    }
  };

  // Abrir modal de meta
  const openNewGoalModal = () => {
    setEditingGoal(null);
    setGoalName('');
    setGoalDescription('');
    setGoalTargetAmount('');
    setGoalCurrentAmount('0');
    setGoalTargetDate('');
    setGoalColor('#2E9658');
    setGoalStatus('active');
    setGoalFormError(null);
    setIsGoalModalOpen(true);
  };

  const openEditGoalModal = (goal: FinancialGoalItem) => {
    setEditingGoal(goal);
    setGoalName(goal.name);
    setGoalDescription(goal.description || '');
    setGoalTargetAmount(String(goal.target_amount));
    setGoalCurrentAmount(String(goal.current_amount));
    setGoalTargetDate(goal.target_date || '');
    setGoalColor(goal.color || '#2E9658');
    setGoalStatus(goal.status);
    setGoalFormError(null);
    setIsGoalModalOpen(true);
  };

  const handleSaveGoal = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGoalFormError(null);

    if (goalName.trim().length < 2) {
      setGoalFormError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }

    const parsedTarget = parseMonetaryInput(goalTargetAmount);
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      setGoalFormError('Informe um valor alvo válido maior que zero.');
      return;
    }

    const parsedCurrent =
      goalCurrentAmount.trim() === '' ? 0 : parseMonetaryInput(goalCurrentAmount);
    if (!Number.isFinite(parsedCurrent) || parsedCurrent < 0) {
      setGoalFormError('O valor já acumulado deve ser maior ou igual a zero.');
      return;
    }

    setIsSavingGoal(true);
    try {
      if (editingGoal) {
        await updateFinancialGoal(
          editingGoal.id,
          {
            name: goalName.trim(),
            description: goalDescription.trim() || null,
            target_amount: parsedTarget,
            current_amount: parsedCurrent,
            target_date: goalTargetDate || null,
            color: goalColor,
            status: goalStatus,
          },
          context
        );
        showToast('Meta atualizada', 'As informações da meta foram salvas.');
      } else {
        await createFinancialGoal({
          context,
          name: goalName.trim(),
          description: goalDescription.trim() || null,
          target_amount: parsedTarget,
          current_amount: parsedCurrent,
          target_date: goalTargetDate || null,
          color: goalColor,
        });
        showToast('Meta criada', `Meta "${goalName.trim()}" adicionada ao seu planejamento.`);
      }

      setIsGoalModalOpen(false);
      setActiveTab('goals');
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError ? err.message : 'Erro ao salvar meta financeira.';
      setGoalFormError(msg);
    } finally {
      setIsSavingGoal(false);
    }
  };

  // Aporte / Resgate em Meta
  const openContribModal = (goal: FinancialGoalItem, mode: 'deposit' | 'withdraw' = 'deposit') => {
    setContribGoal(goal);
    setContribMode(mode);
    setContribAmount('');
    setContribError(null);
  };

  const handleSaveContribution = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!contribGoal) return;
    setContribError(null);

    const parsed = parseMonetaryInput(contribAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setContribError('Informe um valor positivo para a operação.');
      return;
    }

    const signedAmount = contribMode === 'deposit' ? parsed : -parsed;

    setIsSavingContrib(true);
    try {
      const updated = await contributeFinancialGoal(contribGoal.id, signedAmount, context);
      showToast(
        contribMode === 'deposit' ? 'Aporte registrado' : 'Resgate registrado',
        updated.status === 'completed'
          ? `Parabéns! A meta "${updated.name}" atingiu 100%.`
          : `Saldo atual da meta: ${formatCurrency(updated.current_amount)}.`
      );
      setContribGoal(null);
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError
          ? err.message
          : 'Não foi possível atualizar o saldo da meta.';
      setContribError(msg);
    } finally {
      setIsSavingContrib(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setIsDeleting(true);
    try {
      if (deletingTarget.type === 'budget') {
        await deleteBudget(deletingTarget.item.id, context);
        showToast('Orçamento removido', 'O limite desta categoria foi excluído.');
      } else {
        await deleteFinancialGoal(deletingTarget.item.id, context);
        showToast('Meta excluída', 'A meta financeira foi removida.');
      }
      setDeletingTarget(null);
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError ? err.message : 'Não foi possível concluir a exclusão.';
      showToast('Erro', msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const summary = overview?.summary;
  const budgets = overview?.budgets || [];
  const unbudgeted = overview?.unbudgeted_categories || [];
  const allGoals = useMemo(() => overview?.goals || [], [overview]);

  const filteredGoals = useMemo(() => {
    if (goalFilter === 'all') return allGoals;
    return allGoals.filter((g) => g.status === goalFilter);
  }, [allGoals, goalFilter]);

  const contribPreview = useMemo(() => {
    if (!contribGoal) return null;
    const parsed = parseMonetaryInput(contribAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    const delta = contribMode === 'deposit' ? parsed : -parsed;
    const nextCurrent = Math.round((contribGoal.current_amount + delta) * 100) / 100;
    const nextPct =
      contribGoal.target_amount > 0
        ? Math.round((Math.max(0, nextCurrent) / contribGoal.target_amount) * 1000) / 10
        : 0;
    return { nextCurrent, nextPct };
  }, [contribGoal, contribAmount, contribMode]);

  const forecastSeries: PlanningForecastMonthPoint[] = useMemo(
    () => forecast?.monthly_forecast ?? [],
    [forecast]
  );

  const forecastChartPeak = useMemo(() => {
    const peak = forecastSeries.reduce(
      (max, item) => Math.max(max, item.expected_income, item.expected_expense),
      0
    );
    return peak > 0 ? peak * 1.12 : 1000;
  }, [forecastSeries]);

  const focusedForecastPoint = useMemo(() => {
    if (forecastSeries.length === 0) return null;
    if (hoveredForecastYm) {
      const found = forecastSeries.find((m) => m.ym === hoveredForecastYm);
      if (found) return found;
    }
    return forecastSeries[0];
  }, [forecastSeries, hoveredForecastYm]);

  const reserveBaseline = forecast?.emergency_reserve_baseline;
  const existingReserveGoal = reserveBaseline?.existing_reserve_goal ?? null;

  const effectiveReserveCostStr =
    reserveCostOverride !== null
      ? reserveCostOverride
      : reserveBaseline && reserveBaseline.avg_monthly_expense > 0
      ? String(reserveBaseline.avg_monthly_expense)
      : '';

  const effectiveReserveSavedStr =
    reserveSavedOverride !== null
      ? reserveSavedOverride
      : existingReserveGoal
      ? String(existingReserveGoal.current_amount)
      : '0';

  const reserveCalc = useMemo(() => {
    const parsedCost = parseMonetaryInput(effectiveReserveCostStr);
    const monthlyCost = Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost : 0;
    const targetAmount = Math.round(monthlyCost * reserveMonthsTarget * 100) / 100;

    const parsedSaved =
      effectiveReserveSavedStr.trim() === '' ? 0 : parseMonetaryInput(effectiveReserveSavedStr);
    const currentSaved = Number.isFinite(parsedSaved) && parsedSaved >= 0 ? parsedSaved : 0;

    const remaining = Math.round(Math.max(0, targetAmount - currentSaved) * 100) / 100;
    const progressPercent =
      targetAmount > 0 ? Math.round((currentSaved / targetAmount) * 1000) / 10 : 0;

    const parsedMonthlyContrib =
      reserveMonthlyContrib.trim() === '' ? 0 : parseMonetaryInput(reserveMonthlyContrib);
    const monthlyContrib =
      Number.isFinite(parsedMonthlyContrib) && parsedMonthlyContrib > 0
        ? parsedMonthlyContrib
        : 0;

    const monthsToComplete =
      remaining > 0 && monthlyContrib > 0 ? Math.ceil(remaining / monthlyContrib) : null;
    const estimatedTargetDate =
      monthsToComplete !== null ? computeTargetDateAfterMonths(monthsToComplete) : null;

    return {
      monthlyCost,
      targetAmount,
      currentSaved,
      remaining,
      progressPercent,
      monthlyContrib,
      monthsToComplete,
      estimatedTargetDate,
    };
  }, [
    effectiveReserveCostStr,
    reserveMonthsTarget,
    effectiveReserveSavedStr,
    reserveMonthlyContrib,
  ]);

  const handleSaveReserveAsGoal = async () => {
    if (reserveCalc.targetAmount <= 0) {
      showToast(
        'Valor inválido',
        'Informe um custo mensal essencial maior que zero para calcular sua reserva.',
        'warning'
      );
      return;
    }

    setIsSavingReserveGoal(true);
    try {
      const description = `Cobertura de ${reserveMonthsTarget} meses com custo mensal base de ${formatCurrency(
        reserveCalc.monthlyCost
      )}.`;

      if (existingReserveGoal) {
        await updateFinancialGoal(
          existingReserveGoal.id,
          {
            target_amount: reserveCalc.targetAmount,
            current_amount: reserveCalc.currentSaved,
            target_date: reserveCalc.estimatedTargetDate || existingReserveGoal.target_date || null,
            description,
          },
          context
        );
        showToast(
          'Meta de reserva atualizada',
          `Novo objetivo definido em ${formatCurrency(reserveCalc.targetAmount)}.`
        );
      } else {
        await createFinancialGoal({
          context,
          name:
            context === 'business'
              ? 'Reserva de Emergência / Caixa'
              : 'Reserva de Emergência',
          description,
          target_amount: reserveCalc.targetAmount,
          current_amount: reserveCalc.currentSaved,
          target_date: reserveCalc.estimatedTargetDate,
          color: '#2E9658',
        });
        showToast(
          'Meta de reserva criada',
          `Reserva de ${formatCurrency(reserveCalc.targetAmount)} adicionada às suas metas.`
        );
      }

      setActiveTab('goals');
      await loadAll();
    } catch (err) {
      const msg =
        err instanceof PlanningApiError
          ? err.message
          : 'Não foi possível salvar a meta de reserva de emergência.';
      showToast('Erro', msg, 'error');
    } finally {
      setIsSavingReserveGoal(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Planejamento e Orçamento"
        description={`Defina limites mensais por categoria e acompanhe suas metas no contexto ${contextLabel}.`}
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'personal' ? 'success' : 'default'}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Planejamento' },
        ]}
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
              <Button variant="secondary" size="sm" onClick={handleResetCurrentMonth}>
                Mês atual
              </Button>
            )}

            <Button variant="secondary" size="sm" onClick={openNewGoalModal}>
              + Nova Meta
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => openNewBudgetModal()}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              + Novo Orçamento
            </Button>
          </div>
        }
      />

      {fetchError && (
        <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-red-900">Erro ao carregar planejamento</p>
              <p className="text-xs text-red-800 mt-0.5">{fetchError}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={loadAll}>
              Tentar novamente
            </Button>
          </div>
        </Card>
      )}

      {/* 4 KPIs Consolidados */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
            Orçamento Planejado
          </p>
          {isLoading ? (
            <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p className="text-2xl font-bold text-neutral-900 mt-1">
              {formatCurrency(summary?.total_planned ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            {summary?.budgets_count ?? 0}{' '}
            {(summary?.budgets_count ?? 0) === 1 ? 'categoria orçada' : 'categorias orçadas'} em{' '}
            {MONTH_NAMES[selectedMonth - 1]}
          </p>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Realizado no Orçamento
            </p>
            {!isLoading && (
              <Badge
                variant={
                  (summary?.usage_percent ?? 0) > 100
                    ? 'error'
                    : (summary?.usage_percent ?? 0) >= 80
                    ? 'warning'
                    : 'success'
                }
                size="sm"
              >
                {summary?.usage_percent ?? 0}%
              </Badge>
            )}
          </div>
          {isLoading ? (
            <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p className="text-2xl font-bold text-neutral-900 mt-1">
              {formatCurrency(summary?.total_spent_budgeted ?? 0)}
            </p>
          )}
          <div className="w-full h-1.5 bg-[#E8EFEA] rounded-full overflow-hidden mt-2">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                (summary?.usage_percent ?? 0) > 100
                  ? 'bg-red-600'
                  : (summary?.usage_percent ?? 0) >= 80
                  ? 'bg-amber-500'
                  : 'bg-[#2E9658]'
              }`}
              style={{ width: `${Math.min(100, summary?.usage_percent ?? 0)}%` }}
            />
          </div>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
            Margem Disponível
          </p>
          {isLoading ? (
            <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p
              className={`text-2xl font-bold mt-1 ${
                (summary?.remaining_budget ?? 0) < 0 ? 'text-red-700' : 'text-[#1F6B43]'
              }`}
            >
              {formatCurrency(summary?.remaining_budget ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            {(summary?.total_unbudgeted_expenses ?? 0) > 0
              ? `+ ${formatCurrency(summary?.total_unbudgeted_expenses ?? 0)} fora do orçamento`
              : 'Todas as despesas do mês estão cobertas'}
          </p>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              Acumulado em Metas
            </p>
            {!isLoading && (
              <Badge variant="success" size="sm">
                {summary?.goals_progress_percent ?? 0}%
              </Badge>
            )}
          </div>
          {isLoading ? (
            <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
          ) : (
            <p className="text-2xl font-bold text-[#1F6B43] mt-1">
              {formatCurrency(summary?.goals_current_total ?? 0)}
            </p>
          )}
          <p className="text-xs text-neutral-600 mt-1">
            De {formatCurrency(summary?.goals_target_total ?? 0)} ({summary?.goals_active_count ?? 0}{' '}
            ativas · {summary?.goals_completed_count ?? 0} concluídas)
          </p>
        </Card>
      </div>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E9E4] pb-3">
        <div className="inline-flex flex-wrap bg-white border border-[#E3E9E4] rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'budgets'
                ? 'bg-[#2E9658] text-white'
                : 'text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900'
            }`}
          >
            Orçamentos ({budgets.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('goals')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'goals'
                ? 'bg-[#2E9658] text-white'
                : 'text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900'
            }`}
          >
            Metas ({allGoals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('forecast')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'forecast'
                ? 'bg-[#2E9658] text-white'
                : 'text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900'
            }`}
          >
            Projeção Futura
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reserve')}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'reserve'
                ? 'bg-[#2E9658] text-white'
                : 'text-neutral-700 hover:bg-[#F6F9F6] hover:text-neutral-900'
            }`}
          >
            Reserva de Emergência
          </button>
        </div>

        {activeTab === 'budgets' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyPreviousMonth}
            disabled={isCopying || isLoading}
          >
            {isCopying ? 'Copiando...' : 'Copiar do mês anterior'}
          </Button>
        )}

        {activeTab === 'goals' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: 'Todas' },
                { key: 'active', label: 'Em andamento' },
                { key: 'completed', label: 'Concluídas' },
                { key: 'archived', label: 'Arquivadas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setGoalFilter(opt.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  goalFilter === opt.key
                    ? 'bg-[#E8F5EC] border-[#2E9658] text-[#1F6B43]'
                    : 'bg-white border-[#E3E9E4] text-neutral-700 hover:bg-[#F6F9F6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'forecast' && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-neutral-700 mr-1">Horizonte:</span>
            {([3, 6, 12] as const).map((horizon) => (
              <button
                key={horizon}
                type="button"
                onClick={() => setForecastMonths(horizon)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  forecastMonths === horizon
                    ? 'bg-[#E8F5EC] border-[#2E9658] text-[#1F6B43]'
                    : 'bg-white border-[#E3E9E4] text-neutral-700 hover:bg-[#F6F9F6]'
                }`}
              >
                {horizon} meses
              </button>
            ))}
          </div>
        )}

        {activeTab === 'reserve' && (
          <span className="text-xs font-medium text-neutral-600">
            Simulador integrado às suas despesas reais ({contextLabel})
          </span>
        )}
      </div>

      {/* CONTEÚDO ABA 1: ORÇAMENTOS DO MÊS */}
      {activeTab === 'budgets' && (
        <div className="space-y-5">
          {/* Alerta de tetos excedidos ou próximos do limite */}
          {!isLoading && ((summary?.exceeded_count ?? 0) > 0 || (summary?.warning_count ?? 0) > 0) && (
            <Card
              padding="md"
              className={`rounded-2xl border ${
                (summary?.exceeded_count ?? 0) > 0
                  ? 'bg-red-50 border-red-200'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <p
                className={`text-sm font-bold ${
                  (summary?.exceeded_count ?? 0) > 0 ? 'text-red-900' : 'text-amber-900'
                }`}
              >
                {(summary?.exceeded_count ?? 0) > 0
                  ? `${summary?.exceeded_count} ${
                      summary?.exceeded_count === 1 ? 'categoria ultrapassou' : 'categorias ultrapassaram'
                    } o limite planejado em ${periodLabel}.`
                  : `${summary?.warning_count} ${
                      summary?.warning_count === 1 ? 'categoria atingiu' : 'categorias atingiram'
                    } 80% ou mais do teto mensal.`}
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  (summary?.exceeded_count ?? 0) > 0 ? 'text-red-800' : 'text-amber-800'
                }`}
              >
                Os cálculos consideram despesas pagas e pendentes (incluindo parcelas) cadastradas em{' '}
                <Link href="/movimentacoes" className="underline font-semibold">
                  Receitas e Despesas
                </Link>
                .
              </p>
            </Card>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-36 bg-neutral-100 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : budgets.length === 0 ? (
            <Card
              padding="lg"
              className="bg-white border border-[#E3E9E4] rounded-2xl text-center py-10"
            >
              <h3 className="text-base font-bold text-neutral-900">
                Nenhum orçamento definido para {periodLabel}
              </h3>
              <p className="text-sm text-neutral-600 mt-1 max-w-md mx-auto">
                Estabeleça tetos de gastos por categoria para acompanhar em tempo real o quanto você já
                comprometeu no mês ou copie os limites do mês anterior.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openNewBudgetModal()}
                  className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                >
                  + Definir primeiro teto
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCopyPreviousMonth}
                  disabled={isCopying}
                >
                  Copiar do mês anterior
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {budgets.map((budget) => {
                const isExceeded = budget.alert_status === 'exceeded';
                const isWarning = budget.alert_status === 'warning';
                const barColor = isExceeded
                  ? '#DC2626'
                  : isWarning
                  ? '#D97706'
                  : budget.category?.color || '#2E9658';

                return (
                  <Card
                    key={budget.id}
                    padding="md"
                    className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: budget.category?.color || '#2E9658' }}
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-neutral-900 truncate">
                            {budget.category?.name || 'Categoria'}
                          </h4>
                          {budget.notes && (
                            <p className="text-xs text-neutral-600 truncate">{budget.notes}</p>
                          )}
                        </div>
                      </div>

                      <Badge
                        variant={isExceeded ? 'error' : isWarning ? 'warning' : 'success'}
                        size="sm"
                      >
                        {isExceeded
                          ? `Excedido (${budget.usage_percent}%)`
                          : isWarning
                          ? `Atenção (${budget.usage_percent}%)`
                          : `${budget.usage_percent}%`}
                      </Badge>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs mb-1.5">
                        <span className="text-neutral-700">
                          Gasto:{' '}
                          <strong className="text-neutral-900 text-sm">
                            {formatCurrency(budget.spent_total)}
                          </strong>
                        </span>
                        <span className="text-neutral-700">
                          Teto:{' '}
                          <strong className="text-neutral-900 text-sm">
                            {formatCurrency(budget.planned_amount)}
                          </strong>
                        </span>
                      </div>

                      <div className="w-full h-2.5 bg-[#E8EFEA] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, budget.usage_percent)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs mt-2">
                        <span className="text-neutral-600">
                          Pago: {formatCurrency(budget.spent_paid)} · Previsto:{' '}
                          {formatCurrency(budget.spent_pending)}
                        </span>
                        <span
                          className={`font-bold ${
                            budget.remaining_amount < 0 ? 'text-red-700' : 'text-[#1F6B43]'
                          }`}
                        >
                          {budget.remaining_amount < 0
                            ? `Passou ${formatCurrency(Math.abs(budget.remaining_amount))}`
                            : `Restam ${formatCurrency(budget.remaining_amount)}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EEF3EF]">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditBudgetModal(budget)}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingTarget({ type: 'budget', item: budget })}
                        className="text-red-700 hover:bg-red-50"
                      >
                        Remover
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Categorias com gastos mas sem teto definido */}
          {!isLoading && unbudgeted.length > 0 && (
            <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
              <div className="mb-3">
                <h3 className="text-sm font-bold text-neutral-900">
                  Despesas sem teto definido em {periodLabel}
                </h3>
                <p className="text-xs text-neutral-600">
                  Estas categorias já possuem despesas registradas no mês, mas ainda não têm um limite
                  mensal configurado.
                </p>
              </div>
              <div className="divide-y divide-[#EEF3EF]">
                {unbudgeted.map((item) => (
                  <div
                    key={`${item.category_id ?? 'none'}-${item.name}`}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-sm font-semibold text-neutral-900 truncate">
                        {item.name}
                      </span>
                      <span className="text-xs text-neutral-600">
                        ({item.movements_count}{' '}
                        {item.movements_count === 1 ? 'lançamento' : 'lançamentos'})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-sm font-bold text-red-700">
                        {formatCurrency(item.spent_total)}
                      </span>
                      {item.category_id !== null && item.status === 'active' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openNewBudgetModal(item.category_id || undefined)}
                        >
                          Definir teto
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* CONTEÚDO ABA 2: METAS FINANCEIRAS & RESERVA */}
      {activeTab === 'goals' && (
        <div className="space-y-4">
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <div key={i} className="h-44 bg-neutral-100 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : filteredGoals.length === 0 ? (
            <Card
              padding="lg"
              className="bg-white border border-[#E3E9E4] rounded-2xl text-center py-10"
            >
              <h3 className="text-base font-bold text-neutral-900">
                {allGoals.length === 0
                  ? 'Nenhuma meta financeira criada ainda'
                  : 'Nenhuma meta neste filtro'}
              </h3>
              <p className="text-sm text-neutral-600 mt-1 max-w-md mx-auto">
                Crie sua reserva de emergência, fundo de caixa ou objetivos futuros e acompanhe os
                aportes mensais necessários para alcançá-los.
              </p>
              <div className="mt-5">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openNewGoalModal}
                  className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                >
                  + Criar primeira meta
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredGoals.map((goal) => {
                const accent = goal.color || '#2E9658';
                const statusBadge =
                  goal.status === 'completed'
                    ? { label: 'Concluída', variant: 'success' as const }
                    : goal.status === 'archived'
                    ? { label: 'Arquivada', variant: 'default' as const }
                    : { label: 'Em andamento', variant: 'info' as const };

                return (
                  <Card
                    key={goal.id}
                    padding="md"
                    className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-9 rounded-full flex-shrink-0"
                            style={{ backgroundColor: accent }}
                          />
                          <div className="min-w-0">
                            <h4 className="text-base font-bold text-neutral-900 truncate">
                              {goal.name}
                            </h4>
                            {goal.description && (
                              <p className="text-xs text-neutral-600 line-clamp-2">
                                {goal.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <Badge variant={statusBadge.variant} size="sm">
                          {statusBadge.label}
                        </Badge>
                      </div>

                      <div className="mt-4">
                        <div className="flex items-baseline justify-between text-xs mb-1.5">
                          <span className="text-neutral-700">
                            Acumulado:{' '}
                            <strong className="text-sm font-bold text-neutral-900">
                              {formatCurrency(goal.current_amount)}
                            </strong>
                          </span>
                          <span className="font-bold text-[#1F6B43]">
                            {goal.progress_percent}%
                          </span>
                        </div>

                        <div className="w-full h-2.5 bg-[#E8EFEA] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, goal.progress_percent)}%`,
                              backgroundColor: accent,
                            }}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 mt-3 p-2.5 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] text-xs">
                          <div>
                            <p className="text-neutral-600">Objetivo</p>
                            <p className="font-bold text-neutral-900">
                              {formatCurrency(goal.target_amount)}
                            </p>
                          </div>
                          <div>
                            <p className="text-neutral-600">Falta atingir</p>
                            <p className="font-bold text-neutral-900">
                              {formatCurrency(goal.remaining_amount)}
                            </p>
                          </div>
                          {goal.target_date && (
                            <div>
                              <p className="text-neutral-600">Prazo</p>
                              <p className="font-semibold text-neutral-900">
                                {formatDateBr(goal.target_date)}
                              </p>
                            </div>
                          )}
                          {goal.suggested_monthly_contribution !== null &&
                            goal.suggested_monthly_contribution !== undefined && (
                              <div>
                                <p className="text-neutral-600">Aporte sugerido</p>
                                <p className="font-bold text-[#1F6B43]">
                                  {formatCurrency(goal.suggested_monthly_contribution)}/mês
                                </p>
                              </div>
                            )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EEF3EF]">
                      {goal.status !== 'archived' ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => openContribModal(goal, 'deposit')}
                            className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                          >
                            + Aportar
                          </Button>
                          {goal.current_amount > 0 && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openContribModal(goal, 'withdraw')}
                            >
                              Resgatar
                            </Button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-600">Meta arquivada</span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openEditGoalModal(goal)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeletingTarget({ type: 'goal', item: goal })}
                          className="text-red-700 hover:bg-red-50"
                        >
                          Excluir
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CONTEÚDO ABA 3: PROJEÇÃO DE FLUXO FUTURO */}
      {activeTab === 'forecast' && (
        <div className="space-y-5">
          {forecastError && (
            <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-medium text-red-900">{forecastError}</p>
                <Button variant="secondary" size="sm" onClick={loadAll}>
                  Tentar novamente
                </Button>
              </div>
            </Card>
          )}

          {/* Alertas de pendências vencidas e risco de saldo negativo */}
          {!isForecastLoading && forecast && (forecast.overdue_carryover.payable_count > 0 || forecast.overdue_carryover.receivable_count > 0) && (
            <Card padding="md" className="bg-amber-50 border border-amber-200 rounded-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-amber-900">
                    Pendências anteriores não entram automaticamente na curva futura
                  </p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Existem{' '}
                    {forecast.overdue_carryover.payable_count > 0 && (
                      <span>
                        <strong>{forecast.overdue_carryover.payable_count}</strong> conta(s) a pagar em atraso (
                        {formatCurrency(forecast.overdue_carryover.payable_total)})
                      </span>
                    )}
                    {forecast.overdue_carryover.payable_count > 0 &&
                      forecast.overdue_carryover.receivable_count > 0 &&
                      ' e '}
                    {forecast.overdue_carryover.receivable_count > 0 && (
                      <span>
                        <strong>{forecast.overdue_carryover.receivable_count}</strong> recebimento(s) em atraso (
                        {formatCurrency(forecast.overdue_carryover.receivable_total)})
                      </span>
                    )}
                    .
                  </p>
                </div>
                <Link href="/contas-a-pagar-receber" className="flex-shrink-0">
                  <Button variant="secondary" size="sm">
                    Ver pendências
                  </Button>
                </Link>
              </div>
            </Card>
          )}

          {!isForecastLoading && forecast && forecast.summary.negative_months_count > 0 && (
            <Card padding="md" className="bg-red-50 border border-red-200 rounded-2xl">
              <p className="text-sm font-bold text-red-900">
                Atenção: saldo projetado negativo em {forecast.summary.negative_months_count}{' '}
                {forecast.summary.negative_months_count === 1 ? 'mês' : 'meses'}
              </p>
              <p className="text-xs text-red-800 mt-0.5">
                O menor saldo estimado ocorre em{' '}
                <strong>{formatYmLabel(forecast.summary.lowest_balance_ym)}</strong>:{' '}
                <strong>{formatCurrency(forecast.summary.lowest_projected_balance)}</strong>.
              </p>
            </Card>
          )}

          {/* 4 KPIs da Projeção */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
              <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
                Saldo Atual Base
              </p>
              {isForecastLoading ? (
                <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
              ) : (
                <p
                  className={`text-2xl font-bold mt-1 ${
                    (forecast?.current_balance ?? 0) < 0 ? 'text-red-700' : 'text-neutral-900'
                  }`}
                >
                  {formatCurrency(forecast?.current_balance ?? 0)}
                </p>
              )}
              <p className="text-xs text-neutral-600 mt-1">
                Saldo consolidado das contas ativas
              </p>
            </Card>

            <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
              <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
                Receitas Previstas ({forecastMonths}m)
              </p>
              {isForecastLoading ? (
                <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
              ) : (
                <p className="text-2xl font-bold text-[#1F6B43] mt-1">
                  {formatCurrency(forecast?.summary.total_expected_income ?? 0)}
                </p>
              )}
              <p className="text-xs text-neutral-600 mt-1">
                Lançamentos a receber no horizonte
              </p>
            </Card>

            <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
              <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
                Despesas & Parcelas ({forecastMonths}m)
              </p>
              {isForecastLoading ? (
                <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
              ) : (
                <p className="text-2xl font-bold text-red-700 mt-1">
                  {formatCurrency(forecast?.summary.total_expected_expense ?? 0)}
                </p>
              )}
              <p className="text-xs text-neutral-600 mt-1">
                Parcelas:{' '}
                <strong className="text-neutral-900">
                  {formatCurrency(forecast?.summary.total_installment_expense ?? 0)}
                </strong>
              </p>
            </Card>

            <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
              <p className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
                Saldo Projetado Final
              </p>
              {isForecastLoading ? (
                <div className="h-7 w-28 bg-neutral-200 rounded animate-pulse my-2" />
              ) : (
                <p
                  className={`text-2xl font-bold mt-1 ${
                    (forecast?.summary.ending_projected_balance ?? 0) >= 0
                      ? 'text-[#1F6B43]'
                      : 'text-red-700'
                  }`}
                >
                  {formatCurrency(forecast?.summary.ending_projected_balance ?? 0)}
                </p>
              )}
              <p className="text-xs text-neutral-600 mt-1">
                Fluxo líquido:{' '}
                <strong
                  className={
                    (forecast?.summary.net_projected_flow ?? 0) >= 0
                      ? 'text-[#1F6B43]'
                      : 'text-red-700'
                  }
                >
                  {(forecast?.summary.net_projected_flow ?? 0) > 0 ? '+' : ''}
                  {formatCurrency(forecast?.summary.net_projected_flow ?? 0)}
                </strong>
              </p>
            </Card>
          </div>

          {/* Gráfico de Projeção Mensal */}
          <Card padding="lg" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Projeção Mensal de Entradas e Saídas ({forecastMonths} meses)
                </h3>
                <p className="text-xs text-neutral-600">
                  Considera parcelas pendentes e receitas/despesas agendadas no contexto {contextLabel}.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold text-neutral-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#2E9658]" />
                  Receitas Previstas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  Despesas Previstas
                </span>
              </div>
            </div>

            {focusedForecastPoint && !isForecastLoading && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] mb-4 text-xs">
                <div>
                  <p className="text-neutral-600">Mês em foco</p>
                  <p className="text-sm font-bold text-neutral-900">
                    {formatYmLabel(focusedForecastPoint.ym)}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Receitas previstas</p>
                  <p className="text-sm font-bold text-[#1F6B43]">
                    {formatCurrency(focusedForecastPoint.expected_income)}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Despesas (Parcelas)</p>
                  <p className="text-sm font-bold text-red-700">
                    {formatCurrency(focusedForecastPoint.expected_expense)}{' '}
                    <span className="text-xs font-medium text-neutral-600">
                      ({formatCurrency(focusedForecastPoint.installment_expense)})
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Saldo projetado ao final</p>
                  <p
                    className={`text-sm font-bold ${
                      focusedForecastPoint.projected_ending_balance >= 0
                        ? 'text-[#1F6B43]'
                        : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(focusedForecastPoint.projected_ending_balance)}
                  </p>
                </div>
              </div>
            )}

            {isForecastLoading ? (
              <div className="h-56 bg-neutral-100 rounded-xl animate-pulse" />
            ) : (
              <div className="overflow-x-auto pb-2">
                <div
                  className="grid gap-2 items-end h-56 border-b border-[#E3E9E4] pb-2 min-w-[440px]"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, forecastSeries.length)}, minmax(44px, 1fr))`,
                  }}
                >
                  {forecastSeries.map((point) => {
                    const incPct = Math.max(
                      point.expected_income > 0 ? 4 : 0,
                      Math.round((point.expected_income / forecastChartPeak) * 100)
                    );
                    const expPct = Math.max(
                      point.expected_expense > 0 ? 4 : 0,
                      Math.round((point.expected_expense / forecastChartPeak) * 100)
                    );
                    const isHover = hoveredForecastYm === point.ym;

                    return (
                      <button
                        key={point.ym}
                        type="button"
                        onMouseEnter={() => setHoveredForecastYm(point.ym)}
                        onMouseLeave={() => setHoveredForecastYm(null)}
                        onFocus={() => setHoveredForecastYm(point.ym)}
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

          {/* Tabela Mês a Mês + Compromissos Parcelados */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card
              padding="lg"
              className="lg:col-span-7 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs"
            >
              <h3 className="text-base font-bold text-neutral-900 mb-3">
                Detalhamento Mês a Mês
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E3E9E4] text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                      <th className="py-2 pr-2">Mês</th>
                      <th className="py-2 px-2 text-right">Receitas</th>
                      <th className="py-2 px-2 text-right">Parcelas</th>
                      <th className="py-2 px-2 text-right">Outras</th>
                      <th className="py-2 px-2 text-right">Fluxo</th>
                      <th className="py-2 pl-2 text-right">Saldo Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3EF]">
                    {forecastSeries.map((row) => (
                      <tr key={row.ym} className="hover:bg-[#F6F9F6]">
                        <td className="py-2.5 pr-2 font-semibold text-neutral-900 whitespace-nowrap">
                          {MONTH_SHORT[row.month - 1]}/{row.year}
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-[#1F6B43] whitespace-nowrap">
                          {formatCurrency(row.expected_income)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-medium text-red-700 whitespace-nowrap">
                          {formatCurrency(row.installment_expense)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-neutral-700 whitespace-nowrap">
                          {formatCurrency(row.other_expense)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-bold whitespace-nowrap ${
                            row.net_flow >= 0 ? 'text-[#1F6B43]' : 'text-red-700'
                          }`}
                        >
                          {row.net_flow > 0 ? '+' : ''}
                          {formatCurrency(row.net_flow)}
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-bold whitespace-nowrap ${
                            row.projected_ending_balance >= 0 ? 'text-neutral-900' : 'text-red-700'
                          }`}
                        >
                          {formatCurrency(row.projected_ending_balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card
              padding="lg"
              className="lg:col-span-5 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-base font-bold text-neutral-900">
                    Parcelamentos Ativos
                  </h3>
                  <p className="text-xs text-neutral-600">
                    Compromissos mensais até a quitação
                  </p>
                </div>
                <Link
                  href="/movimentacoes"
                  className="text-xs font-semibold text-[#1F6B43] hover:underline"
                >
                  Gerenciar
                </Link>
              </div>

              {isForecastLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 bg-neutral-100 rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : !forecast || forecast.active_installment_plans.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 bg-[#F6F9F6] rounded-xl border border-dashed border-[#D3DFD6]">
                  <p className="text-sm font-semibold text-neutral-900">
                    Nenhum parcelamento em aberto
                  </p>
                  <p className="text-xs text-neutral-600 mt-1">
                    Compras parceladas cadastradas em Receitas e Despesas aparecerão aqui com a data de quitação.
                  </p>
                  <Link href="/movimentacoes" className="mt-3">
                    <Button variant="secondary" size="sm">
                      Lançar despesa parcelada
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {forecast.active_installment_plans.map((plan) => (
                    <div
                      key={plan.installment_group_id}
                      className="p-3 rounded-xl border border-[#E3E9E4] bg-[#F6F9F6]/60 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-neutral-900 truncate">
                            {plan.description}
                          </p>
                          {plan.counterparty && (
                            <p className="text-xs text-neutral-600 truncate">{plan.counterparty}</p>
                          )}
                        </div>
                        <Badge variant="warning" size="sm">
                          Faltam {plan.remaining_installments}
                          {plan.total_installments ? `/${plan.total_installments}` : ''}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <span className="text-neutral-700">
                          Parcela:{' '}
                          <strong className="text-neutral-900">
                            {formatCurrency(plan.monthly_amount)}
                          </strong>{' '}
                          · Restante:{' '}
                          <strong className="text-red-700">
                            {formatCurrency(plan.total_remaining_amount)}
                          </strong>
                        </span>
                        <span className="text-neutral-600">
                          Quita em <strong>{formatDateBr(plan.last_due_date)}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* CONTEÚDO ABA 4: CALCULADORA DE RESERVA DE EMERGÊNCIA */}
      {activeTab === 'reserve' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Parâmetros da Calculadora */}
          <Card
            padding="lg"
            className="lg:col-span-6 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-neutral-900">
                Calculadora de Reserva de Emergência
              </h3>
              <p className="text-xs text-neutral-600 mt-0.5">
                Simule quanto precisa guardar no contexto {contextLabel} com base no seu custo de vida mensal.
              </p>
            </div>

            <div className="space-y-1.5">
              <Input
                label="Custo Mensal Essencial (R$)"
                placeholder="Ex.: 3500,00"
                value={effectiveReserveCostStr}
                onChange={(value) => setReserveCostOverride(value)}
              />
              {reserveBaseline && reserveBaseline.avg_monthly_expense > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F6F9F6] border border-[#E3E9E4] rounded-xl px-3 py-2">
                  <span className="text-neutral-700">
                    Média real dos últimos {reserveBaseline.months_with_data}{' '}
                    {reserveBaseline.months_with_data === 1 ? 'mês' : 'meses'}:{' '}
                    <strong className="text-neutral-900">
                      {formatCurrency(reserveBaseline.avg_monthly_expense)}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setReserveCostOverride(String(reserveBaseline.avg_monthly_expense))
                    }
                    className="font-semibold text-[#1F6B43] hover:underline cursor-pointer"
                  >
                    Usar média real
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-neutral-800 mb-1.5">
                Meses de Cobertura Desejados
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[3, 6, 9, 12].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setReserveMonthsTarget(m)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      reserveMonthsTarget === m
                        ? 'bg-[#E8F5EC] border-[#2E9658] text-[#1F6B43]'
                        : 'bg-white border-[#E3E9E4] text-neutral-700 hover:bg-[#F6F9F6]'
                    }`}
                  >
                    {m} meses{m === 6 ? ' (Ideal)' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Valor Já Reservado (R$)"
                placeholder="Ex.: 5000,00"
                value={effectiveReserveSavedStr}
                onChange={(value) => setReserveSavedOverride(value)}
              />
              <Input
                label="Aporte Mensal Pretendido (R$)"
                placeholder="Ex.: 800,00"
                value={reserveMonthlyContrib}
                onChange={(value) => setReserveMonthlyContrib(value)}
              />
            </div>
          </Card>

          {/* Painel de Resultado e Conversão em Meta */}
          <Card
            padding="lg"
            className="lg:col-span-6 bg-white border border-[#E3E9E4] rounded-2xl shadow-xs flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-neutral-600">
                    Reserva Ideal Recomendada ({reserveMonthsTarget} meses)
                  </span>
                  <p className="text-3xl font-bold text-[#1F6B43] mt-1">
                    {formatCurrency(reserveCalc.targetAmount)}
                  </p>
                </div>
                <Badge
                  variant={
                    reserveCalc.progressPercent >= 100
                      ? 'success'
                      : reserveCalc.progressPercent >= 50
                      ? 'info'
                      : 'warning'
                  }
                  size="sm"
                >
                  {reserveCalc.progressPercent}% atingido
                </Badge>
              </div>

              <div>
                <div className="w-full h-3 bg-[#E8EFEA] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2E9658] rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, reserveCalc.progressPercent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-neutral-700 mt-1.5">
                  <span>
                    Guardado: <strong className="text-neutral-900">{formatCurrency(reserveCalc.currentSaved)}</strong>
                  </span>
                  <span>
                    Falta:{' '}
                    <strong className="text-neutral-900">
                      {formatCurrency(reserveCalc.remaining)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] text-xs">
                <div>
                  <p className="text-neutral-600">Cobertura atual estimada</p>
                  <p className="text-sm font-bold text-neutral-900 mt-0.5">
                    {reserveCalc.monthlyCost > 0
                      ? `${(reserveCalc.currentSaved / reserveCalc.monthlyCost).toFixed(1).replace('.', ',')} meses`
                      : 'Informe o custo mensal'}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-600">Prazo para concluir reserva</p>
                  <p className="text-sm font-bold text-[#1F6B43] mt-0.5">
                    {reserveCalc.remaining === 0 && reserveCalc.targetAmount > 0
                      ? 'Reserva já completa!'
                      : reserveCalc.monthsToComplete !== null
                      ? `${reserveCalc.monthsToComplete} ${
                          reserveCalc.monthsToComplete === 1 ? 'mês' : 'meses'
                        } (${formatDateBr(reserveCalc.estimatedTargetDate)})`
                      : 'Informe um aporte mensal'}
                  </p>
                </div>
              </div>

              {existingReserveGoal && (
                <div className="p-3 rounded-xl bg-[#E8F5EC]/70 border border-[#C6E5D0] text-xs text-neutral-800">
                  Meta vinculada encontrada: <strong>{existingReserveGoal.name}</strong> (atual:{' '}
                  {formatCurrency(existingReserveGoal.current_amount)} / alvo:{' '}
                  {formatCurrency(existingReserveGoal.target_amount)}).
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EEF3EF]">
              <span className="text-xs text-neutral-600">
                Salve esta simulação nas suas Metas para acompanhar aportes mensais.
              </span>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveReserveAsGoal}
                disabled={isSavingReserveGoal || reserveCalc.targetAmount <= 0}
                className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
              >
                {isSavingReserveGoal
                  ? 'Salvando...'
                  : existingReserveGoal
                  ? 'Atualizar Meta de Reserva'
                  : 'Criar Meta de Reserva'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* MODAL: CRIAR / EDITAR ORÇAMENTO */}
      <Modal
        open={isBudgetModalOpen}
        onClose={() => setIsBudgetModalOpen(false)}
        title={
          editingBudget
            ? `Editar Orçamento — ${editingBudget.category?.name || ''}`
            : `Novo Orçamento (${periodLabel})`
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsBudgetModalOpen(false)}
              disabled={isSavingBudget}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleSaveBudget()}
              disabled={isSavingBudget || (!editingBudget && availableCategoriesForNewBudget.length === 0)}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              {isSavingBudget ? 'Salvando...' : editingBudget ? 'Salvar alterações' : 'Definir teto'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSaveBudget} className="space-y-4">
          {budgetFormError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {budgetFormError}
            </div>
          )}

          {!editingBudget && availableCategoriesForNewBudget.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p className="font-bold">
                {expenseCategories.length === 0
                  ? 'Nenhuma categoria de despesa cadastrada neste contexto.'
                  : 'Todas as categorias de despesa ativas já possuem orçamento neste mês.'}
              </p>
              <Link href="/categorias" className="inline-block underline font-semibold">
                Criar ou gerenciar categorias de despesa
              </Link>
            </div>
          ) : (
            <>
              {!editingBudget && (
                <Select
                  label="Categoria de Despesa"
                  value={budgetCategoryId}
                  onChange={(value) => setBudgetCategoryId(value)}
                  options={availableCategoriesForNewBudget.map((cat) => ({
                    value: String(cat.id),
                    label: cat.name,
                  }))}
                />
              )}

              <Input
                label="Limite Mensal Planejado (R$)"
                placeholder="Ex.: 1200,00"
                value={budgetAmount}
                onChange={(value) => setBudgetAmount(value)}
                required
              />

              <Input
                label="Observações (opcional)"
                placeholder="Ex.: Inclui mercado e feira"
                value={budgetNotes}
                onChange={(value) => setBudgetNotes(value)}
              />
            </>
          )}
        </form>
      </Modal>

      {/* MODAL: CRIAR / EDITAR META */}
      <Modal
        open={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        title={editingGoal ? `Editar Meta — ${editingGoal.name}` : 'Nova Meta Financeira'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsGoalModalOpen(false)}
              disabled={isSavingGoal}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleSaveGoal()}
              disabled={isSavingGoal}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              {isSavingGoal ? 'Salvando...' : editingGoal ? 'Salvar alterações' : 'Criar meta'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          {goalFormError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {goalFormError}
            </div>
          )}

          <Input
            label="Nome da Meta"
            placeholder="Ex.: Reserva de Emergência"
            value={goalName}
            onChange={(value) => setGoalName(value)}
            required
          />

          <Input
            label="Descrição (opcional)"
            placeholder="Ex.: Equivalente a 6 meses de custos fixos"
            value={goalDescription}
            onChange={(value) => setGoalDescription(value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Valor Alvo (R$)"
              placeholder="Ex.: 20000,00"
              value={goalTargetAmount}
              onChange={(value) => setGoalTargetAmount(value)}
              required
            />

            <Input
              label="Valor Já Acumulado (R$)"
              placeholder="Ex.: 2500,00"
              value={goalCurrentAmount}
              onChange={(value) => setGoalCurrentAmount(value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-neutral-800 mb-1">
                Data Alvo (opcional)
              </label>
              <input
                type="date"
                value={goalTargetDate}
                onChange={(e) => setGoalTargetDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:border-[#2E9658]"
              />
            </div>

            {editingGoal && (
              <Select
                label="Status"
                value={goalStatus}
                onChange={(value) => setGoalStatus(value as FinancialGoalStatus)}
                options={[
                  { value: 'active', label: 'Em andamento' },
                  { value: 'completed', label: 'Concluída' },
                  { value: 'archived', label: 'Arquivada' },
                ]}
              />
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-800 mb-1.5">
              Cor da Meta
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {GOAL_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setGoalColor(hex)}
                  aria-label={`Selecionar cor ${hex}`}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    goalColor === hex ? 'ring-2 ring-offset-2 ring-neutral-900 scale-110' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* MODAL: APORTE / RESGATE EM META */}
      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={contribGoal ? `Movimentar Meta — ${contribGoal.name}` : 'Movimentar Meta'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setContribGoal(null)}
              disabled={isSavingContrib}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleSaveContribution()}
              disabled={isSavingContrib}
              className={
                contribMode === 'deposit'
                  ? '!bg-[#2E9658] hover:!bg-[#1F6B43]'
                  : '!bg-red-600 hover:!bg-red-700'
              }
            >
              {isSavingContrib
                ? 'Salvando...'
                : contribMode === 'deposit'
                ? 'Confirmar aporte'
                : 'Confirmar resgate'}
            </Button>
          </div>
        }
      >
        {contribGoal && (
          <form onSubmit={handleSaveContribution} className="space-y-4">
            {contribError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {contribError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setContribMode('deposit')}
                className={`py-2 px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                  contribMode === 'deposit'
                    ? 'bg-[#E8F5EC] border-[#2E9658] text-[#1F6B43]'
                    : 'bg-white border-[#E3E9E4] text-neutral-700'
                }`}
              >
                + Aporte
              </button>
              <button
                type="button"
                onClick={() => setContribMode('withdraw')}
                className={`py-2 px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                  contribMode === 'withdraw'
                    ? 'bg-red-50 border-red-400 text-red-800'
                    : 'bg-white border-[#E3E9E4] text-neutral-700'
                }`}
              >
                - Resgate
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F6F9F6] border border-[#E3E9E4] text-xs flex items-center justify-between">
              <span className="text-neutral-700">Acumulado atual:</span>
              <strong className="text-neutral-900">
                {formatCurrency(contribGoal.current_amount)} /{' '}
                {formatCurrency(contribGoal.target_amount)}
              </strong>
            </div>

            <Input
              label={contribMode === 'deposit' ? 'Valor do Aporte (R$)' : 'Valor do Resgate (R$)'}
              placeholder="Ex.: 500,00"
              value={contribAmount}
              onChange={(value) => setContribAmount(value)}
              required
            />

            {contribPreview && (
              <div className="p-3 rounded-xl bg-[#E8F5EC]/70 border border-[#C6E5D0] text-xs space-y-1">
                <p className="font-semibold text-neutral-900">
                  Novo saldo previsto:{' '}
                  <span
                    className={
                      contribPreview.nextCurrent < 0 ? 'text-red-700' : 'text-[#1F6B43]'
                    }
                  >
                    {formatCurrency(contribPreview.nextCurrent)}
                  </span>{' '}
                  ({contribPreview.nextPct}% da meta)
                </p>
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* DIALOG: CONFIRMAÇÃO DE EXCLUSÃO */}
      <ConfirmDialog
        open={Boolean(deletingTarget)}
        onClose={() => setDeletingTarget(null)}
        onConfirm={handleConfirmDelete}
        title={
          deletingTarget?.type === 'budget'
            ? 'Remover orçamento da categoria?'
            : 'Excluir meta financeira?'
        }
        description={
          deletingTarget?.type === 'budget'
            ? `O teto mensal da categoria "${deletingTarget.item.category?.name || ''}" para ${periodLabel} será removido. Suas movimentações financeiras não serão afetadas.`
            : `A meta "${deletingTarget?.item.name || ''}" será removida permanentemente.`
        }
        confirmText="Remover"
        loading={isDeleting}
        variant="danger"
      />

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

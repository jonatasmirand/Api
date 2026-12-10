'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useFinancialContext } from '@/contexts/FinancialContext';
import { ContextSwitcher, PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Badge } from '@/components/data-display/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/forms/Input';
import { Select } from '@/components/forms/Select';
import { Modal } from '@/components/overlays/Modal';
import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import { Toast } from '@/components/feedback/Toast';
import {
  archiveCategory,
  CategoriesApiError,
  createCategory,
  listCategories,
  restoreCategory,
  seedDefaultCategories,
  updateCategory,
} from '@/services/categories';
import {
  CategoriesSummary,
  Category,
  CategoryStatus,
  CategoryType,
  SelectOption,
} from '@/types';

const TYPE_OPTIONS: SelectOption[] = [
  { value: 'income', label: 'Receita' },
  { value: 'expense', label: 'Despesa' },
];

const PRESET_COLORS = [
  { hex: '#2E9658', label: 'Verde' },
  { hex: '#1F6B43', label: 'Verde Escuro' },
  { hex: '#0D9488', label: 'Turquesa' },
  { hex: '#2563EB', label: 'Azul' },
  { hex: '#7C3AED', label: 'Roxo' },
  { hex: '#EA580C', label: 'Laranja' },
  { hex: '#DC2626', label: 'Vermelho' },
  { hex: '#D97706', label: 'Âmbar' },
  { hex: '#475569', label: 'Grafite' },
];

type TypeFilter = 'all' | CategoryType;
type StatusFilter = 'all' | CategoryStatus;

interface CategoryFormState {
  name: string;
  type: CategoryType;
  color: string;
  description: string;
}

const DEFAULT_FORM: CategoryFormState = {
  name: '',
  type: 'expense',
  color: '#EA580C',
  description: '',
};

export default function CategoriasPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();

  const [categories, setCategories] = useState<Category[]>([]);
  const [summary, setSummary] = useState<CategoriesSummary>({
    active_count: 0,
    archived_count: 0,
    income_count: 0,
    expense_count: 0,
    total_count: 0,
  });

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  // Modais
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);

  // Formulários
  const [createForm, setCreateForm] = useState<CategoryFormState>(DEFAULT_FORM);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [editForm, setEditForm] = useState<CategoryFormState>(DEFAULT_FORM);
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [isArchiving, setIsArchiving] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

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
    setIsEditOpen(false);
    setIsArchiveOpen(false);
    setIsRestoreOpen(false);
    setSelectedCategory(null);
  }

  const fetchCategoriesData = useCallback(async () => {
    return listCategories({
      context,
      type: typeFilter === 'all' ? undefined : typeFilter,
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: searchQuery || undefined,
      limit: 100,
    });
  }, [context, typeFilter, statusFilter, searchQuery]);

  const loadCategories = useCallback(async () => {
    if (!isHydrated) return;
    setIsLoading(true);
    setFetchError(null);

    try {
      const response = await fetchCategoriesData();
      setCategories(response.data || []);
      setSummary(
        response.summary || {
          active_count: 0,
          archived_count: 0,
          income_count: 0,
          expense_count: 0,
          total_count: 0,
        }
      );
    } catch (err) {
      const msg =
        err instanceof CategoriesApiError ? err.message : 'Falha ao carregar categorias.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [fetchCategoriesData, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const run = async () => {
      try {
        const response = await fetchCategoriesData();
        if (cancelled) return;
        setFetchError(null);
        setCategories(response.data || []);
        setSummary(
          response.summary || {
            active_count: 0,
            archived_count: 0,
            income_count: 0,
            expense_count: 0,
            total_count: 0,
          }
        );
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof CategoriesApiError ? err.message : 'Falha ao carregar categorias.';
        setFetchError(msg);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [fetchCategoriesData, isHydrated]);

  const handleSeedDefaults = async () => {
    setIsSeeding(true);
    try {
      const res = await seedDefaultCategories(context);
      showToast(
        res.created_count > 0 ? 'Categorias padrão criadas!' : 'Categorias já cadastradas',
        res.created_count > 0
          ? `${res.created_count} categorias foram adicionadas ao contexto ${contextLabel}.`
          : `Todas as categorias padrão já existem no contexto ${contextLabel}.`,
        res.created_count > 0 ? 'success' : 'info'
      );
      await loadCategories();
    } catch (err) {
      const msg =
        err instanceof CategoriesApiError ? err.message : 'Erro ao criar categorias padrão.';
      showToast('Erro', msg, 'error');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleOpenCreate = () => {
    setCreateForm(DEFAULT_FORM);
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setCreateError(null);

    const name = createForm.name.trim();
    if (name.length < 2 || name.length > 80) {
      setCreateError('O nome da categoria deve ter entre 2 e 80 caracteres.');
      return;
    }

    setIsCreating(true);
    try {
      const created = await createCategory({
        name,
        type: createForm.type,
        context,
        color: createForm.color || null,
        description: createForm.description.trim() || null,
      });
      setIsCreateOpen(false);
      showToast('Categoria criada!', `"${created.name}" adicionada ao contexto ${contextLabel}.`);
      await loadCategories();
    } catch (err) {
      const msg = err instanceof CategoriesApiError ? err.message : 'Erro ao criar categoria.';
      setCreateError(msg);
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenEdit = (category: Category) => {
    if (category.status === 'archived') {
      showToast('Categoria arquivada', 'Restaure a categoria antes de editar.', 'warning');
      return;
    }
    setSelectedCategory(category);
    setEditForm({
      name: category.name,
      type: category.type,
      color: category.color || (category.type === 'income' ? '#2E9658' : '#DC2626'),
      description: category.description || '',
    });
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleEditSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedCategory) return;
    setEditError(null);

    const name = editForm.name.trim();
    if (name.length < 2 || name.length > 80) {
      setEditError('O nome da categoria deve ter entre 2 e 80 caracteres.');
      return;
    }

    setIsUpdating(true);
    try {
      const updated = await updateCategory(
        selectedCategory.id,
        {
          name,
          type: editForm.type,
          color: editForm.color || null,
          description: editForm.description.trim() || null,
        },
        context
      );
      setIsEditOpen(false);
      showToast('Categoria atualizada!', `"${updated.name}" foi salva.`);
      await loadCategories();
    } catch (err) {
      const msg = err instanceof CategoriesApiError ? err.message : 'Erro ao atualizar categoria.';
      setEditError(msg);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!selectedCategory) return;
    setIsArchiving(true);
    try {
      await archiveCategory(selectedCategory.id, context);
      setIsArchiveOpen(false);
      showToast('Categoria arquivada', `"${selectedCategory.name}" foi arquivada.`);
      await loadCategories();
    } catch (err) {
      const msg = err instanceof CategoriesApiError ? err.message : 'Erro ao arquivar categoria.';
      showToast('Erro ao arquivar', msg, 'error');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!selectedCategory) return;
    setIsRestoring(true);
    try {
      await restoreCategory(selectedCategory.id, context);
      setIsRestoreOpen(false);
      showToast('Categoria restaurada!', `"${selectedCategory.name}" está ativa novamente.`);
      await loadCategories();
    } catch (err) {
      const msg = err instanceof CategoriesApiError ? err.message : 'Erro ao restaurar categoria.';
      showToast('Erro ao restaurar', msg, 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const hasFilters = typeFilter !== 'all' || statusFilter !== 'active' || Boolean(searchQuery);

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
        title="Categorias"
        description="Organize receitas e despesas em categorias personalizadas por contexto."
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'business' ? 'default' : 'success'}
        breadcrumbs={[
          { label: 'Painel', href: '/dashboard' },
          { label: 'Categorias' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ContextSwitcher className="sm:hidden" />
            <Button
              variant="secondary"
              size="md"
              loading={isSeeding}
              onClick={handleSeedDefaults}
              className="border-[#E3E9E4] bg-white hover:bg-[#E8F5EC] text-[#1F6B43]"
            >
              Criar Categorias Padrão
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleOpenCreate}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43] shadow-sm flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span>Nova Categoria</span>
            </Button>
          </div>
        }
      />

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Categorias de Receita
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="50px" height="28px" />
            ) : (
              <p className="text-2xl font-bold text-[#1F6B43]">{summary.income_count}</p>
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            Ativas para entradas ({contextLabel.toLowerCase()})
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Categorias de Despesa
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="50px" height="28px" />
            ) : (
              <p className="text-2xl font-bold text-red-600">{summary.expense_count}</p>
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            Ativas para saídas ({contextLabel.toLowerCase()})
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
            Arquivadas
          </span>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="50px" height="28px" />
            ) : (
              <p className="text-2xl font-bold text-neutral-700">{summary.archived_count}</p>
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            Preservadas para manter o histórico
          </span>
        </Card>
      </div>

      {/* Filtros */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'all', label: 'Todos os tipos' },
                  { value: 'income', label: `Receitas (${summary.income_count})` },
                  { value: 'expense', label: `Despesas (${summary.expense_count})` },
                ] as { value: TypeFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setTypeFilter(tab.value)}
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

            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'active', label: 'Ativas' },
                  { value: 'archived', label: 'Arquivadas' },
                  { value: 'all', label: 'Todas' },
                ] as { value: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    statusFilter === tab.value
                      ? 'bg-white text-[#1F6B43] font-semibold shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearchQuery(searchInput.trim());
            }}
            className="flex items-center gap-2 sm:max-w-xs w-full"
          >
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar categoria..."
              className="flex-1 px-3.5 py-2 text-xs bg-neutral-50/60 border border-[#E3E9E4] rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:bg-white"
            />
            <Button type="submit" variant="secondary" size="sm" className="border-[#E3E9E4]">
              Buscar
            </Button>
          </form>
        </div>
      </Card>

      {/* Lista de Categorias */}
      <Card padding="none" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs overflow-hidden">
        {fetchError && !isLoading && (
          <div className="p-6">
            <ErrorState
              title="Erro ao carregar categorias"
              description={fetchError}
              onRetry={loadCategories}
            />
          </div>
        )}

        {!fetchError && isLoading && (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={`cat-skel-${idx}`} width="100%" height="96px" variant="rectangular" />
            ))}
          </div>
        )}

        {!fetchError && !isLoading && categories.length === 0 && (
          <div className="py-12 px-4">
            <EmptyState
              title={
                hasFilters
                  ? 'Nenhuma categoria encontrada'
                  : `Nenhuma categoria cadastrada no contexto ${contextLabel}`
              }
              description={
                hasFilters
                  ? 'Ajuste os filtros ou limpe a busca para visualizar suas categorias.'
                  : 'Você pode cadastrar categorias manualmente ou gerar o conjunto padrão recomendado com 1 clique.'
              }
              action={
                hasFilters ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setTypeFilter('all');
                      setStatusFilter('active');
                      setSearchInput('');
                      setSearchQuery('');
                    }}
                  >
                    Limpar filtros
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={isSeeding}
                      onClick={handleSeedDefaults}
                      className="border-[#E3E9E4]"
                    >
                      Criar Categorias Padrão
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleOpenCreate}
                      className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                    >
                      + Nova Categoria
                    </Button>
                  </div>
                )
              }
            />
          </div>
        )}

        {!fetchError && !isLoading && categories.length > 0 && (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => {
              const isArchived = cat.status === 'archived';
              const isIncome = cat.type === 'income';
              const accent = cat.color || (isIncome ? '#2E9658' : '#DC2626');

              return (
                <div
                  key={cat.id}
                  className={`relative rounded-2xl border border-[#E3E9E4] bg-white p-4 flex flex-col justify-between transition-all hover:shadow-sm ${
                    isArchived ? 'opacity-70 bg-neutral-50/70' : ''
                  }`}
                >
                  <span
                    className="absolute left-0 top-3.5 bottom-3.5 w-1 rounded-r-full"
                    style={{ backgroundColor: accent }}
                  />
                  <div className="pl-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: accent }}
                        />
                        <h3 className="text-sm font-bold text-[#202522] truncate" title={cat.name}>
                          {cat.name}
                        </h3>
                      </div>
                      <Badge variant={isIncome ? 'success' : 'error'} size="sm">
                        {isIncome ? 'Receita' : 'Despesa'}
                      </Badge>
                    </div>
                    <p className="text-xs text-neutral-500 mt-1.5 line-clamp-2 min-h-[2rem]">
                      {cat.description || 'Sem descrição.'}
                    </p>
                  </div>

                  <div className="mt-3 pl-2 pt-2.5 border-t border-[#E3E9E4]/80 flex items-center justify-between">
                    <Badge variant={isArchived ? 'default' : 'primary'} size="sm">
                      {isArchived ? 'Arquivada' : 'Ativa'}
                    </Badge>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(cat)}
                        disabled={isArchived}
                        className={`p-1.5 rounded-lg transition-colors ${
                          isArchived
                            ? 'text-neutral-200 cursor-not-allowed'
                            : 'text-neutral-400 hover:text-[#1F6B43] hover:bg-[#E8F5EC]'
                        }`}
                        title={isArchived ? 'Restaure para editar' : 'Editar categoria'}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                        </svg>
                      </button>

                      {isArchived ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategory(cat);
                            setIsRestoreOpen(true);
                          }}
                          className="p-1.5 text-neutral-500 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                          title="Restaurar categoria"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
                          </svg>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategory(cat);
                            setIsArchiveOpen(true);
                          }}
                          className="p-1.5 text-neutral-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                          title="Arquivar categoria"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0-3-3m3 3 3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Modal Criar */}
      <Modal
        open={isCreateOpen}
        onClose={() => !isCreating && setIsCreateOpen(false)}
        title="Nova Categoria"
        description={`A categoria será criada no contexto ${contextLabel}.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsCreateOpen(false)} disabled={isCreating}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => handleCreateSubmit()}
              loading={isCreating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Cadastrar
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {createError}
            </div>
          )}

          <Input
            label="Nome da categoria"
            required
            placeholder="Ex.: Alimentação, Salário, Fornecedores"
            value={createForm.name}
            onChange={(val) => setCreateForm((p) => ({ ...p, name: val }))}
          />

          <Select
            id="create-category-type"
            label="Tipo"
            required
            value={createForm.type}
            onChange={(val) => {
              const nextType = val as CategoryType;
              setCreateForm((p) => ({
                ...p,
                type: nextType,
                color: nextType === 'income' ? '#2E9658' : '#EA580C',
              }));
            }}
            options={TYPE_OPTIONS}
          />

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-2">Cor</label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setCreateForm((p) => ({ ...p, color: c.hex }))}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    createForm.color === c.hex ? 'border-neutral-900 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                />
              ))}
              <input
                type="color"
                value={createForm.color}
                onChange={(e) => setCreateForm((p) => ({ ...p, color: e.target.value }))}
                className="w-8 h-8 rounded-lg border border-neutral-300 cursor-pointer p-0.5 bg-white"
              />
            </div>
          </div>

          <Input
            label="Descrição (opcional)"
            placeholder="Breve observação..."
            value={createForm.description}
            onChange={(val) => setCreateForm((p) => ({ ...p, description: val }))}
          />
        </form>
      </Modal>

      {/* Modal Editar */}
      <Modal
        open={isEditOpen}
        onClose={() => !isUpdating && setIsEditOpen(false)}
        title="Editar Categoria"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsEditOpen(false)} disabled={isUpdating}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => handleEditSubmit()}
              loading={isUpdating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Salvar
            </Button>
          </>
        }
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {editError}
            </div>
          )}

          <Input
            label="Nome da categoria"
            required
            value={editForm.name}
            onChange={(val) => setEditForm((p) => ({ ...p, name: val }))}
          />

          <Select
            id="edit-category-type"
            label="Tipo"
            required
            value={editForm.type}
            onChange={(val) => setEditForm((p) => ({ ...p, type: val as CategoryType }))}
            options={TYPE_OPTIONS}
          />

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-2">Cor</label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setEditForm((p) => ({ ...p, color: c.hex }))}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    editForm.color === c.hex ? 'border-neutral-900 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                />
              ))}
              <input
                type="color"
                value={editForm.color}
                onChange={(e) => setEditForm((p) => ({ ...p, color: e.target.value }))}
                className="w-8 h-8 rounded-lg border border-neutral-300 cursor-pointer p-0.5 bg-white"
              />
            </div>
          </div>

          <Input
            label="Descrição (opcional)"
            value={editForm.description}
            onChange={(val) => setEditForm((p) => ({ ...p, description: val }))}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={isArchiveOpen}
        onClose={() => setIsArchiveOpen(false)}
        onConfirm={handleConfirmArchive}
        variant="warning"
        title="Arquivar categoria?"
        description={
          selectedCategory
            ? `Deseja arquivar a categoria "${selectedCategory.name}"? Lançamentos antigos serão preservados.`
            : 'Deseja arquivar esta categoria?'
        }
        confirmText="Arquivar"
        loading={isArchiving}
      />

      <ConfirmDialog
        open={isRestoreOpen}
        onClose={() => setIsRestoreOpen(false)}
        onConfirm={handleConfirmRestore}
        variant="info"
        title="Restaurar categoria?"
        description={
          selectedCategory
            ? `Deseja reativar a categoria "${selectedCategory.name}"?`
            : 'Deseja reativar esta categoria?'
        }
        confirmText="Restaurar"
        loading={isRestoring}
      />
    </PageContainer>
  );
}

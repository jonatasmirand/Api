'use client';

import React, { useCallback, useEffect, useState } from 'react';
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
import {
  BankConnectionsPanel,
  PluggyConnectWidget,
} from '@/components/open-finance';
import {
  archiveFinancialAccount,
  createFinancialAccount,
  FinancialAccountsApiError,
  getFinancialAccountById,
  listFinancialAccounts,
  restoreFinancialAccount,
  updateFinancialAccount,
} from '@/services/financialAccounts';
import {
  createOpenFinanceConnectToken,
  disconnectBankConnection,
  listBankConnections,
  OpenFinanceApiError,
  registerBankConnection,
  syncBankConnection,
} from '@/services/openFinance';
import {
  BankConnection,
  FinancialAccount,
  FinancialAccountOrigin,
  FinancialAccountStatus,
  FinancialAccountType,
  FinancialAccountsSummary,
  SelectOption,
} from '@/types';

const ACCOUNT_TYPE_OPTIONS: SelectOption[] = [
  { value: 'checking', label: 'Conta corrente' },
  { value: 'savings', label: 'Poupança' },
  { value: 'digital_wallet', label: 'Carteira digital' },
  { value: 'cash', label: 'Dinheiro em espécie' },
  { value: 'investment', label: 'Conta de investimentos' },
  { value: 'other', label: 'Outros' },
];

const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  digital_wallet: 'Carteira digital',
  cash: 'Dinheiro em espécie',
  investment: 'Conta de investimentos',
  other: 'Outros',
};

const PRESET_COLORS = [
  { hex: '#2E9658', label: 'Verde FinGestão' },
  { hex: '#1F6B43', label: 'Verde Escuro' },
  { hex: '#820AD1', label: 'Roxo' },
  { hex: '#FF7A00', label: 'Laranja' },
  { hex: '#2563EB', label: 'Azul' },
  { hex: '#DC2626', label: 'Vermelho' },
  { hex: '#D97706', label: 'Âmbar' },
  { hex: '#334155', label: 'Grafite' },
];

type StatusFilter = 'all' | FinancialAccountStatus;
type OriginFilter = 'all' | FinancialAccountOrigin;

interface AccountFormState {
  name: string;
  type: FinancialAccountType;
  institution: string;
  initial_balance: string;
  color: string;
  description: string;
}

const DEFAULT_FORM_STATE: AccountFormState = {
  name: '',
  type: 'checking',
  institution: '',
  initial_balance: '0,00',
  color: '#2E9658',
  description: '',
};

function parseBrazilianCurrency(input: string): number | null {
  const cleaned = input.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

function formatNumberToInput(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatDateTime(dateString?: string | null): string {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDisplayBalance(account: FinancialAccount): number {
  if (account.origin === 'open_finance' && account.bank_balance !== null && account.bank_balance !== undefined) {
    return Number(account.bank_balance);
  }
  return Number(account.initial_balance || 0);
}

export default function ContasPage() {
  const { context, contextLabel, isHydrated } = useFinancialContext();

  // Listagem e filtros de contas
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [summary, setSummary] = useState<FinancialAccountsSummary>({
    total_initial_balance: 0,
    total_balance: 0,
    active_count: 0,
    archived_count: 0,
    manual_count: 0,
    connected_count: 0,
    total_count: 0,
  });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 12;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Open Finance (Conexões Bancárias — Etapas 2 e 3)
  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(true);
  const [isOpeningConnect, setIsOpeningConnect] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectToken, setConnectToken] = useState<string | null>(null);
  const [connectUpdateItemId, setConnectUpdateItemId] = useState<string | null>(null);
  const [syncingConnectionId, setSyncingConnectionId] = useState<number | null>(null);
  const [selectedConnection, setSelectedConnection] = useState<BankConnection | null>(null);
  const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  // Modais de contas
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isRestoreOpen, setIsRestoreOpen] = useState(false);

  const [selectedAccount, setSelectedAccount] = useState<FinancialAccount | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Formulários
  const [createForm, setCreateForm] = useState<AccountFormState>(DEFAULT_FORM_STATE);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [editForm, setEditForm] = useState<AccountFormState>(DEFAULT_FORM_STATE);
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [isArchiving, setIsArchiving] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  // Toast
  const [toast, setToast] = useState<{
    visible: boolean;
    variant: 'success' | 'error' | 'info' | 'warning';
    title: string;
    description?: string;
  }>({
    visible: false,
    variant: 'success',
    title: '',
  });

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

  // Controla troca de contexto sem chamar setState síncrono em useEffect
  const [prevContext, setPrevContext] = useState(context);
  if (prevContext !== context) {
    setPrevContext(context);
    setPage(1);
    setIsDetailsOpen(false);
    setIsEditOpen(false);
    setIsArchiveOpen(false);
    setIsRestoreOpen(false);
    setIsDisconnectOpen(false);
    setConnectModalOpen(false);
    setConnectToken(null);
    setConnectUpdateItemId(null);
    setSelectedAccount(null);
    setSelectedConnection(null);
  }

  // Carrega contas sempre filtradas pelo contexto ativo no cabeçalho
  const fetchAccountsData = useCallback(async () => {
    return listFinancialAccounts({
      context,
      status: statusFilter === 'all' ? undefined : statusFilter,
      origin: originFilter === 'all' ? undefined : originFilter,
      type: typeFilter === 'all' ? undefined : (typeFilter as FinancialAccountType),
      search: searchQuery || undefined,
      page,
      limit,
    });
  }, [context, statusFilter, originFilter, typeFilter, searchQuery, page]);

  const loadAccounts = useCallback(async () => {
    if (!isHydrated) return;

    setIsLoading(true);
    setFetchError(null);

    try {
      const response = await fetchAccountsData();
      setAccounts(response.data || []);
      setSummary(
        response.summary || {
          total_initial_balance: 0,
          total_balance: 0,
          active_count: 0,
          archived_count: 0,
          manual_count: 0,
          connected_count: 0,
          total_count: 0,
        }
      );
      setTotal(response.pagination?.total || 0);
      setPages(response.pagination?.pages || 1);
    } catch (err) {
      const msg =
        err instanceof FinancialAccountsApiError
          ? err.message
          : 'Não foi possível carregar as contas financeiras.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [fetchAccountsData, isHydrated]);

  const loadConnections = useCallback(async () => {
    if (!isHydrated) return;

    setConnectionsLoading(true);
    try {
      const data = await listBankConnections({ context });
      setConnections(data);
    } catch {
      // Falha silenciosa para não bloquear a visualização de contas manuais
      setConnections([]);
    } finally {
      setConnectionsLoading(false);
    }
  }, [context, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const run = async () => {
      try {
        const response = await fetchAccountsData();
        if (cancelled) return;
        setFetchError(null);
        setAccounts(response.data || []);
        setSummary(
          response.summary || {
            total_initial_balance: 0,
            total_balance: 0,
            active_count: 0,
            archived_count: 0,
            manual_count: 0,
            connected_count: 0,
            total_count: 0,
          }
        );
        setTotal(response.pagination?.total || 0);
        setPages(response.pagination?.pages || 1);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof FinancialAccountsApiError
            ? err.message
            : 'Não foi possível carregar as contas financeiras.';
        setFetchError(msg);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [fetchAccountsData, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    const run = async () => {
      try {
        const data = await listBankConnections({ context });
        if (!cancelled) {
          setConnections(data);
        }
      } catch {
        if (!cancelled) {
          setConnections([]);
        }
      } finally {
        if (!cancelled) {
          setConnectionsLoading(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [context, isHydrated]);

  // Open Finance — Iniciar fluxo de conexão ou reconexão via Pluggy Connect
  const handleStartBankConnection = async (reconnectConnection?: BankConnection) => {
    setIsOpeningConnect(true);
    try {
      const tokenData = await createOpenFinanceConnectToken({
        context,
        connectionId: reconnectConnection?.id,
      });
      setConnectToken(tokenData.connectToken);
      setConnectUpdateItemId(tokenData.updateItemId || null);
      setConnectModalOpen(true);
    } catch (err) {
      const msg =
        err instanceof OpenFinanceApiError
          ? err.message
          : 'Não foi possível iniciar a conexão Open Finance.';
      showToast('Conexão Open Finance', msg, 'error');
    } finally {
      setIsOpeningConnect(false);
    }
  };

  const handlePluggySuccess = useCallback(
    async (externalItemId: string) => {
      setConnectModalOpen(false);
      setConnectToken(null);
      setConnectUpdateItemId(null);

      try {
        const result = await registerBankConnection({
          externalItemId,
          context,
        });

        const count = result.stats?.accounts_synced ?? result.accounts?.length ?? 0;
        showToast(
          'Instituição conectada com sucesso!',
          `${result.connection.institution_name} sincronizada (${count} ${
            count === 1 ? 'conta importada' : 'contas importadas'
          } no contexto ${contextLabel}).`
        );
        await Promise.all([loadConnections(), loadAccounts()]);
      } catch (err) {
        const msg =
          err instanceof OpenFinanceApiError
            ? err.message
            : 'Conexão autorizada, mas houve erro ao importar as contas.';
        showToast('Erro ao importar contas', msg, 'error');
      }
    },
    [context, contextLabel, loadAccounts, loadConnections, showToast]
  );

  const handlePluggyError = useCallback(
    (message: string) => {
      setConnectModalOpen(false);
      setConnectToken(null);
      setConnectUpdateItemId(null);
      showToast('Erro no Pluggy Connect', message, 'error');
    },
    [showToast]
  );

  const handlePluggyClose = useCallback(() => {
    setConnectModalOpen(false);
    setConnectToken(null);
    setConnectUpdateItemId(null);
  }, []);

  // Open Finance — Sincronização manual
  const handleSyncConnection = async (connection: BankConnection) => {
    setSyncingConnectionId(connection.id);
    try {
      const result = await syncBankConnection(connection.id, context);
      const count = result.stats?.accounts_synced ?? 0;
      showToast(
        'Sincronização concluída!',
        `${connection.institution_name}: ${count} ${
          count === 1 ? 'conta atualizada' : 'contas atualizadas'
        }.`
      );
      await Promise.all([loadConnections(), loadAccounts()]);
    } catch (err) {
      const msg =
        err instanceof OpenFinanceApiError
          ? err.message
          : 'Não foi possível sincronizar esta instituição.';
      showToast(
        'Sincronização',
        msg,
        err instanceof OpenFinanceApiError && err.status === 429 ? 'warning' : 'error'
      );
    } finally {
      setSyncingConnectionId(null);
    }
  };

  // Open Finance — Desconexão
  const handleOpenDisconnect = (connection: BankConnection) => {
    setSelectedConnection(connection);
    setIsDisconnectOpen(true);
  };

  const handleConfirmDisconnect = async () => {
    if (!selectedConnection) return;
    setIsDisconnecting(true);
    try {
      await disconnectBankConnection(selectedConnection.id, context);
      setIsDisconnectOpen(false);
      showToast(
        'Instituição desconectada',
        `${selectedConnection.institution_name} foi desconectada. Suas contas importadas foram preservadas.`
      );
      await Promise.all([loadConnections(), loadAccounts()]);
    } catch (err) {
      const msg =
        err instanceof OpenFinanceApiError
          ? err.message
          : 'Não foi possível desconectar a instituição.';
      showToast('Erro ao desconectar', msg, 'error');
    } finally {
      setIsDisconnecting(false);
    }
  };

  // Pesquisa
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleClearFilters = () => {
    setStatusFilter('all');
    setOriginFilter('all');
    setTypeFilter('all');
    setSearchInput('');
    setSearchQuery('');
    setPage(1);
  };

  // Cadastro manual
  const handleOpenCreate = () => {
    setCreateForm(DEFAULT_FORM_STATE);
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setCreateError(null);

    const trimmedName = createForm.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setCreateError('O nome da conta deve ter entre 2 e 100 caracteres.');
      return;
    }

    const parsedBalance = parseBrazilianCurrency(createForm.initial_balance);
    if (parsedBalance === null || parsedBalance < 0) {
      setCreateError('Informe um saldo inicial válido e não negativo (ex.: 0,00 ou 1.500,00).');
      return;
    }

    setIsCreating(true);
    try {
      const created = await createFinancialAccount({
        name: trimmedName,
        type: createForm.type,
        context,
        institution: createForm.institution.trim() || null,
        initial_balance: parsedBalance,
        color: createForm.color || null,
        description: createForm.description.trim() || null,
      });

      setIsCreateOpen(false);
      showToast(
        'Conta cadastrada com sucesso!',
        `"${created.name}" foi adicionada ao contexto ${contextLabel}.`
      );
      setPage(1);
      await loadAccounts();
    } catch (err) {
      const msg =
        err instanceof FinancialAccountsApiError
          ? err.message
          : 'Não foi possível cadastrar a conta financeira.';
      setCreateError(msg);
    } finally {
      setIsCreating(false);
    }
  };

  // Edição
  const handleOpenEdit = (account: FinancialAccount) => {
    if (account.status === 'archived') {
      showToast(
        'Conta arquivada',
        'Restaure a conta antes de editar suas informações.',
        'warning'
      );
      return;
    }

    setSelectedAccount(account);
    setEditForm({
      name: account.name,
      type: account.type,
      institution: account.institution || '',
      initial_balance: formatNumberToInput(account.initial_balance),
      color: account.color || '#2E9658',
      description: account.description || '',
    });
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleEditSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedAccount) return;
    setEditError(null);

    const trimmedName = editForm.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setEditError('O nome da conta deve ter entre 2 e 100 caracteres.');
      return;
    }

    const isOpenFinance = selectedAccount.origin === 'open_finance';
    let parsedBalance: number | undefined;

    if (!isOpenFinance) {
      const parsed = parseBrazilianCurrency(editForm.initial_balance);
      if (parsed === null || parsed < 0) {
        setEditError('Informe um saldo inicial válido e não negativo (ex.: 0,00 ou 1.500,00).');
        return;
      }
      parsedBalance = parsed;
    }

    setIsUpdating(true);
    try {
      const updated = await updateFinancialAccount(
        selectedAccount.id,
        {
          name: trimmedName,
          type: editForm.type,
          institution: editForm.institution.trim() || null,
          ...(isOpenFinance ? {} : { initial_balance: parsedBalance }),
          color: editForm.color || null,
          description: editForm.description.trim() || null,
        },
        context
      );

      setIsEditOpen(false);
      showToast('Conta atualizada com sucesso!', `As alterações em "${updated.name}" foram salvas.`);
      await loadAccounts();
    } catch (err) {
      const msg =
        err instanceof FinancialAccountsApiError
          ? err.message
          : 'Não foi possível atualizar a conta financeira.';
      setEditError(msg);
    } finally {
      setIsUpdating(false);
    }
  };

  // Detalhes
  const handleOpenDetails = async (account: FinancialAccount) => {
    setSelectedAccount(account);
    setIsDetailsOpen(true);
    setDetailsLoading(true);

    try {
      const fresh = await getFinancialAccountById(account.id, context);
      setSelectedAccount(fresh);
    } catch {
      // Mantém os dados já carregados da listagem se a consulta falhar
    } finally {
      setDetailsLoading(false);
    }
  };

  // Arquivamento
  const handleOpenArchive = (account: FinancialAccount) => {
    setSelectedAccount(account);
    setIsArchiveOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!selectedAccount) return;
    setIsArchiving(true);

    try {
      const archived = await archiveFinancialAccount(selectedAccount.id, context);
      setIsArchiveOpen(false);
      showToast(
        'Conta arquivada com sucesso!',
        `"${archived.name}" foi arquivada e poderá ser restaurada quando desejar.`
      );
      await loadAccounts();
    } catch (err) {
      const msg =
        err instanceof FinancialAccountsApiError
          ? err.message
          : 'Não foi possível arquivar a conta.';
      showToast('Erro ao arquivar', msg, 'error');
    } finally {
      setIsArchiving(false);
    }
  };

  // Restauração
  const handleOpenRestore = (account: FinancialAccount) => {
    setSelectedAccount(account);
    setIsRestoreOpen(true);
  };

  const handleConfirmRestore = async () => {
    if (!selectedAccount) return;
    setIsRestoring(true);

    try {
      const restored = await restoreFinancialAccount(selectedAccount.id, context);
      setIsRestoreOpen(false);
      showToast(
        'Conta restaurada com sucesso!',
        `"${restored.name}" voltou para suas contas ativas.`
      );
      await loadAccounts();
    } catch (err) {
      const msg =
        err instanceof FinancialAccountsApiError
          ? err.message
          : 'Não foi possível restaurar a conta.';
      showToast('Erro ao restaurar', msg, 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const hasActiveFilters =
    statusFilter !== 'all' ||
    originFilter !== 'all' ||
    typeFilter !== 'all' ||
    Boolean(searchQuery);

  const consolidatedActiveBalance =
    summary.total_balance !== undefined ? summary.total_balance : summary.total_initial_balance;

  return (
    <PageContainer>
      {/* Widget Oficial Pluggy Connect (Carregamento sob demanda no cliente) */}
      <PluggyConnectWidget
        open={connectModalOpen}
        connectToken={connectToken}
        updateItemId={connectUpdateItemId}
        onSuccess={handlePluggySuccess}
        onError={handlePluggyError}
        onClose={handlePluggyClose}
      />

      {/* Toast Flutuante */}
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

      {/* Cabeçalho da Página */}
      <PageHeader
        title="Contas Financeiras"
        description="Gerencie suas contas bancárias, carteiras e saldos disponíveis."
        badge={`Contexto ${contextLabel}`}
        badgeVariant={context === 'business' ? 'default' : 'success'}
        breadcrumbs={[
          { label: 'Painel', href: '/dashboard' },
          { label: 'Contas Financeiras' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ContextSwitcher className="sm:hidden" />
            <Button
              variant="secondary"
              size="md"
              loading={isOpeningConnect}
              onClick={() => handleStartBankConnection()}
              className="border-[#E3E9E4] bg-white hover:bg-[#E8F5EC] text-[#1F6B43] flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18"
                />
              </svg>
              <span>Conectar Banco</span>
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
              <span>Nova Conta</span>
            </Button>
          </div>
        }
      />

      {/* Cards de Resumo (Dados reais do contexto selecionado) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Saldo total das contas ativas
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#E8F5EC] text-[#2E9658] flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="150px" height="28px" />
            ) : (
              <CurrencyDisplay
                value={consolidatedActiveBalance}
                size="lg"
                className="text-2xl font-bold text-[#1F6B43] tracking-tight"
              />
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            {(summary.connected_count ?? 0) > 0
              ? `Bancárias + manuais ativas no contexto ${contextLabel.toLowerCase()}`
              : `Soma das contas ativas no contexto ${contextLabel.toLowerCase()}`}
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Contas ativas
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#E8F5EC] text-[#2E9658] flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="60px" height="28px" />
            ) : (
              <p className="text-2xl font-bold text-neutral-900 tracking-tight">
                {summary.active_count}
              </p>
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            {summary.manual_count ?? 0} manuais • {summary.connected_count ?? 0} Open Finance
          </span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Contas arquivadas
            </span>
            <div className="w-9 h-9 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0-3-3m3 3 3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-2">
            {isLoading ? (
              <Skeleton width="60px" height="28px" />
            ) : (
              <p className="text-2xl font-bold text-neutral-700 tracking-tight">
                {summary.archived_count}
              </p>
            )}
          </div>
          <span className="text-[11px] text-neutral-400">
            Preservadas no histórico e restauráveis
          </span>
        </Card>
      </div>

      {/* Painel de Instituições Conectadas via Open Finance */}
      <BankConnectionsPanel
        connections={connections}
        isLoading={connectionsLoading}
        syncingId={syncingConnectionId}
        contextLabel={contextLabel}
        onConnectNew={() => handleStartBankConnection()}
        onSync={handleSyncConnection}
        onReconnect={(conn) => handleStartBankConnection(conn)}
        onDisconnect={handleOpenDisconnect}
      />

      {/* Barra de Filtros e Pesquisa */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6">
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
          {/* Abas de Status */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'all', label: `Todas (${summary.total_count})` },
                  { value: 'active', label: `Ativas (${summary.active_count})` },
                  { value: 'archived', label: `Arquivadas (${summary.archived_count})` },
                ] as { value: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E9658] ${
                    statusFilter === tab.value
                      ? 'bg-white text-[#1F6B43] font-semibold shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Filtro de Origem (Manual vs Open Finance) */}
            <div className="inline-flex items-center bg-neutral-100/90 p-1 rounded-xl border border-[#E3E9E4]">
              {(
                [
                  { value: 'all', label: 'Todas origens' },
                  { value: 'manual', label: 'Manuais' },
                  { value: 'open_finance', label: 'Open Finance' },
                ] as { value: OriginFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setOriginFilter(tab.value);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E9658] ${
                    originFilter === tab.value
                      ? 'bg-white text-[#1F6B43] font-semibold shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pesquisa e Tipo */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 xl:justify-end">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 sm:max-w-xs">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                  </svg>
                </div>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por nome ou instituição..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-neutral-50/60 border border-[#E3E9E4] rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:bg-white transition-all"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
                      setPage(1);
                    }}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-neutral-400 hover:text-neutral-600"
                    title="Limpar pesquisa"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
              <Button type="submit" variant="secondary" size="sm" className="border-[#E3E9E4]">
                Buscar
              </Button>
            </form>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filtrar por tipo de conta"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
              >
                <option value="all">Todos os tipos</option>
                {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  loadAccounts();
                  loadConnections();
                }}
                disabled={isLoading}
                className="p-2 text-neutral-500 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-xl border border-[#E3E9E4] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E9658]"
                title="Atualizar lista"
                aria-label="Atualizar lista de contas"
              >
                <svg
                  className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#2E9658]' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </Card>

      {/* Listagem de Contas */}
      <Card padding="none" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs overflow-hidden">
        {fetchError && !isLoading && (
          <div className="p-6">
            <ErrorState
              title="Falha ao carregar contas financeiras"
              description={fetchError}
              onRetry={loadAccounts}
            />
          </div>
        )}

        {!fetchError && isLoading && (
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={`acc-skel-${index}`}
                className="p-5 rounded-2xl border border-[#E3E9E4] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <Skeleton width="140px" height="18px" />
                  <Skeleton width="70px" height="22px" variant="rectangular" />
                </div>
                <Skeleton width="110px" height="14px" />
                <Skeleton width="120px" height="24px" />
                <div className="pt-2 flex justify-end gap-2">
                  <Skeleton width="28px" height="28px" variant="rectangular" />
                  <Skeleton width="28px" height="28px" variant="rectangular" />
                  <Skeleton width="28px" height="28px" variant="rectangular" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!fetchError && !isLoading && accounts.length === 0 && (
          <div className="py-12 px-4">
            <EmptyState
              title={
                hasActiveFilters
                  ? 'Nenhuma conta encontrada com os filtros atuais'
                  : `Nenhuma conta cadastrada no contexto ${contextLabel}`
              }
              description={
                hasActiveFilters
                  ? 'Tente ajustar os filtros de status, origem, tipo ou o termo pesquisado.'
                  : `Cadastre uma conta manualmente ou conecte sua instituição financeira via Open Finance no ambiente ${contextLabel.toLowerCase()}.`
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                    Limpar filtros
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleStartBankConnection()}
                      className="border-[#E3E9E4]"
                    >
                      Conectar Banco
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleOpenCreate}
                      className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
                    >
                      + Nova Conta
                    </Button>
                  </div>
                )
              }
            />
          </div>
        )}

        {!fetchError && !isLoading && accounts.length > 0 && (
          <>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {accounts.map((account) => {
                const isArchived = account.status === 'archived';
                const isOpenFinance = account.origin === 'open_finance';
                const accentColor = account.color || '#2E9658';
                const displayBalance = getDisplayBalance(account);

                return (
                  <div
                    key={account.id}
                    className={`relative rounded-2xl border border-[#E3E9E4] bg-white p-5 transition-all hover:shadow-sm flex flex-col justify-between ${
                      isArchived ? 'opacity-75 bg-neutral-50/70' : ''
                    }`}
                  >
                    {/* Faixa lateral de identificação visual por cor */}
                    <span
                      className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full"
                      style={{ backgroundColor: accentColor }}
                      aria-hidden="true"
                    />

                    <div>
                      <div className="flex items-start justify-between gap-3 pl-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: accentColor }}
                              aria-hidden="true"
                            />
                            <h3
                              className="text-base font-bold text-[#202522] truncate"
                              title={account.name}
                            >
                              {account.name}
                            </h3>
                          </div>
                          <p className="text-xs text-neutral-500 mt-0.5 truncate">
                            {account.institution || 'Sem instituição informada'}
                            {account.external_account_number ? ` • ${account.external_account_number}` : ''}
                          </p>
                        </div>

                        <Badge variant={isArchived ? 'default' : 'success'} size="sm">
                          {isArchived ? 'Arquivada' : 'Ativa'}
                        </Badge>
                      </div>

                      <div className="mt-4 pl-2 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 text-[11px] font-medium">
                          {ACCOUNT_TYPE_LABELS[account.type]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            isOpenFinance
                              ? 'bg-[#E8F5EC] text-[#1F6B43]'
                              : 'bg-neutral-100/80 text-neutral-500'
                          }`}
                        >
                          {isOpenFinance ? 'Open Finance' : 'Manual'}
                        </span>
                      </div>

                      <div className="mt-4 pl-2 pt-3 border-t border-[#E3E9E4]/80">
                        <p className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                          {isOpenFinance ? 'Saldo bancário' : 'Saldo inicial'}
                        </p>
                        <CurrencyDisplay
                          value={displayBalance}
                          size="lg"
                          className={`mt-0.5 block font-bold ${
                            isArchived
                              ? 'text-neutral-500'
                              : displayBalance < 0
                                ? 'text-red-600'
                                : 'text-[#202522]'
                          }`}
                        />
                        {isOpenFinance && account.balance_synced_at && (
                          <p className="text-[11px] text-neutral-400 mt-0.5">
                            Sincronizado em {formatDateTime(account.balance_synced_at)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Ações */}
                    <div className="mt-4 pl-2 pt-3 border-t border-[#E3E9E4]/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-neutral-400">
                        Criada em {formatDate(account.created_at)}
                      </span>

                      <div className="flex items-center gap-1">
                        {/* Visualizar */}
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(account)}
                          className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
                          title="Visualizar detalhes"
                          aria-label={`Visualizar detalhes de ${account.name}`}
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                          </svg>
                        </button>

                        {/* Editar */}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(account)}
                          disabled={isArchived}
                          className={`p-1.5 rounded-lg transition-colors ${
                            isArchived
                              ? 'text-neutral-200 cursor-not-allowed'
                              : 'text-neutral-400 hover:text-[#1F6B43] hover:bg-[#E8F5EC]'
                          }`}
                          title={
                            isArchived
                              ? 'Restaure a conta para editar'
                              : 'Editar conta'
                          }
                          aria-label={`Editar ${account.name}`}
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                          </svg>
                        </button>

                        {/* Arquivar ou Restaurar */}
                        {isArchived ? (
                          <button
                            type="button"
                            onClick={() => handleOpenRestore(account)}
                            className="p-1.5 text-neutral-500 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                            title="Restaurar conta"
                            aria-label={`Restaurar ${account.name}`}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
                            </svg>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenArchive(account)}
                            className="p-1.5 text-neutral-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Arquivar conta"
                            aria-label={`Arquivar ${account.name}`}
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

            {/* Rodapé de Paginação */}
            <div className="px-5 py-3 border-t border-[#E3E9E4] bg-neutral-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
              <p>
                Mostrando <strong className="text-neutral-800">{accounts.length}</strong> de{' '}
                <strong className="text-neutral-800">{total}</strong>{' '}
                {total === 1 ? 'conta' : 'contas'}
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

      {/* Modal de Cadastro Manual */}
      <Modal
        open={isCreateOpen}
        onClose={() => !isCreating && setIsCreateOpen(false)}
        title="Nova Conta Financeira"
        description={`A conta será cadastrada manualmente no contexto ${contextLabel}.`}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setIsCreateOpen(false)}
              disabled={isCreating}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={() => handleCreateSubmit()}
              loading={isCreating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Cadastrar Conta
            </Button>
          </>
        }
      >
        <form id="create-account-form" onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {createError}
            </div>
          )}

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#E8F5EC]/70 border border-[#2E9658]/20 text-xs">
            <span className="text-neutral-600">Contexto selecionado no cabeçalho:</span>
            <Badge variant={context === 'business' ? 'info' : 'success'} size="sm">
              {contextLabel}
            </Badge>
          </div>

          <Input
            label="Nome da conta"
            required
            placeholder="Ex.: Nubank, Banco do Brasil, Carteira"
            value={createForm.name}
            onChange={(val) => setCreateForm((prev) => ({ ...prev, name: val }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="create-account-type"
              label="Tipo de conta"
              required
              value={createForm.type}
              onChange={(val) =>
                setCreateForm((prev) => ({ ...prev, type: val as FinancialAccountType }))
              }
              options={ACCOUNT_TYPE_OPTIONS}
            />

            <Input
              label="Saldo inicial (R$)"
              required
              placeholder="0,00"
              value={createForm.initial_balance}
              onChange={(val) => setCreateForm((prev) => ({ ...prev, initial_balance: val }))}
              description="Informe 0,00 se a conta começar zerada."
            />
          </div>

          <Input
            label="Instituição financeira"
            placeholder="Ex.: Nubank, Itaú, Caixa (opcional)"
            value={createForm.institution}
            onChange={(val) => setCreateForm((prev) => ({ ...prev, institution: val }))}
          />

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-2">
              Cor de identificação
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setCreateForm((prev) => ({ ...prev, color: c.hex }))}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    createForm.color === c.hex
                      ? 'border-neutral-900 scale-110'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                  aria-label={`Selecionar cor ${c.label}`}
                />
              ))}
              <input
                type="color"
                value={createForm.color || '#2E9658'}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, color: e.target.value }))}
                className="w-8 h-8 rounded-lg border border-neutral-300 cursor-pointer p-0.5 bg-white"
                title="Escolher cor personalizada"
                aria-label="Escolher cor personalizada"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="create-account-description"
              className="block text-sm font-medium text-neutral-700 mb-1"
            >
              Descrição (opcional)
            </label>
            <textarea
              id="create-account-description"
              rows={3}
              value={createForm.description}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Observações sobre o uso desta conta..."
              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      {/* Modal de Edição */}
      <Modal
        open={isEditOpen}
        onClose={() => !isUpdating && setIsEditOpen(false)}
        title="Editar Conta Financeira"
        description="Atualize os dados cadastrais da conta selecionada."
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setIsEditOpen(false)}
              disabled={isUpdating}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={() => handleEditSubmit()}
              loading={isUpdating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Salvar Alterações
            </Button>
          </>
        }
      >
        <form id="edit-account-form" onSubmit={handleEditSubmit} className="space-y-4">
          {editError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {editError}
            </div>
          )}

          {selectedAccount && (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-neutral-50 border border-[#E3E9E4] text-xs">
              <span className="text-neutral-500">
                Contexto fixo (não pode ser alterado após o cadastro):
              </span>
              <Badge variant={selectedAccount.context === 'business' ? 'info' : 'success'} size="sm">
                {selectedAccount.context === 'business' ? 'Empresarial' : 'Pessoal'}
              </Badge>
            </div>
          )}

          <Input
            label="Nome da conta"
            required
            value={editForm.name}
            onChange={(val) => setEditForm((prev) => ({ ...prev, name: val }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              id="edit-account-type"
              label="Tipo de conta"
              required
              value={editForm.type}
              onChange={(val) =>
                setEditForm((prev) => ({ ...prev, type: val as FinancialAccountType }))
              }
              options={ACCOUNT_TYPE_OPTIONS}
            />

            {selectedAccount?.origin === 'open_finance' ? (
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  Saldo bancário (Open Finance)
                </label>
                <div className="px-3.5 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-sm font-semibold text-neutral-700">
                  <CurrencyDisplay value={getDisplayBalance(selectedAccount)} size="sm" />
                </div>
                <p className="mt-1 text-xs text-neutral-400">
                  Atualizado automaticamente via Pluggy.
                </p>
              </div>
            ) : (
              <Input
                label="Saldo inicial (R$)"
                required
                value={editForm.initial_balance}
                onChange={(val) => setEditForm((prev) => ({ ...prev, initial_balance: val }))}
                description="Valor base inicial da conta."
              />
            )}
          </div>

          <Input
            label="Instituição financeira"
            placeholder="Ex.: Nubank, Itaú, Caixa (opcional)"
            value={editForm.institution}
            onChange={(val) => setEditForm((prev) => ({ ...prev, institution: val }))}
          />

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-2">
              Cor de identificação
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setEditForm((prev) => ({ ...prev, color: c.hex }))}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    editForm.color === c.hex
                      ? 'border-neutral-900 scale-110'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                  aria-label={`Selecionar cor ${c.label}`}
                />
              ))}
              <input
                type="color"
                value={editForm.color || '#2E9658'}
                onChange={(e) => setEditForm((prev) => ({ ...prev, color: e.target.value }))}
                className="w-8 h-8 rounded-lg border border-neutral-300 cursor-pointer p-0.5 bg-white"
                title="Escolher cor personalizada"
                aria-label="Escolher cor personalizada"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-account-description"
              className="block text-sm font-medium text-neutral-700 mb-1"
            >
              Descrição (opcional)
            </label>
            <textarea
              id="edit-account-description"
              rows={3}
              value={editForm.description}
              onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Observações sobre o uso desta conta..."
              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658]/30 focus:border-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      {/* Modal de Detalhes */}
      <Modal
        open={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        title={selectedAccount?.name || 'Detalhes da Conta'}
        description="Informações cadastrais e saldo da conta financeira."
        size="md"
        footer={
          <div className="flex items-center gap-2">
            {selectedAccount && selectedAccount.status === 'active' && (
              <Button
                variant="secondary"
                onClick={() => {
                  setIsDetailsOpen(false);
                  handleOpenEdit(selectedAccount);
                }}
              >
                Editar
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() => setIsDetailsOpen(false)}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Fechar
            </Button>
          </div>
        }
      >
        {detailsLoading && !selectedAccount ? (
          <div className="space-y-3">
            <Skeleton width="100%" height="24px" />
            <Skeleton width="80%" height="20px" />
            <Skeleton width="60%" height="20px" />
          </div>
        ) : (
          selectedAccount && (
            <div className="space-y-5">
              {/* Cabeçalho resumido */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-[#F6F9F6] border border-[#E3E9E4]">
                <div className="flex items-center gap-3">
                  <span
                    className="w-4 h-4 rounded-full shrink-0"
                    style={{ backgroundColor: selectedAccount.color || '#2E9658' }}
                  />
                  <div>
                    <p className="text-xs text-neutral-500">
                      {selectedAccount.origin === 'open_finance'
                        ? 'Saldo bancário (Open Finance)'
                        : 'Saldo inicial'}
                    </p>
                    <CurrencyDisplay
                      value={getDisplayBalance(selectedAccount)}
                      size="lg"
                      className="text-xl font-bold text-[#1F6B43]"
                    />
                  </div>
                </div>

                <Badge
                  variant={selectedAccount.status === 'archived' ? 'default' : 'success'}
                  size="sm"
                >
                  {selectedAccount.status === 'archived' ? 'Arquivada' : 'Ativa'}
                </Badge>
              </div>

              {/* Grid de atributos */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Nome
                  </dt>
                  <dd className="mt-1 font-semibold text-neutral-900">{selectedAccount.name}</dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Origem
                  </dt>
                  <dd className="mt-1 font-medium text-neutral-800">
                    {selectedAccount.origin === 'open_finance'
                      ? 'Open Finance (Pluggy)'
                      : 'Cadastro manual'}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Tipo
                  </dt>
                  <dd className="mt-1 font-medium text-neutral-800">
                    {ACCOUNT_TYPE_LABELS[selectedAccount.type]}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Instituição financeira
                  </dt>
                  <dd className="mt-1 font-medium text-neutral-800">
                    {selectedAccount.institution || 'Não informada'}
                    {selectedAccount.external_account_number
                      ? ` (${selectedAccount.external_account_number})`
                      : ''}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Contexto
                  </dt>
                  <dd className="mt-1">
                    <Badge
                      variant={selectedAccount.context === 'business' ? 'info' : 'success'}
                      size="sm"
                    >
                      {selectedAccount.context === 'business' ? 'Empresarial' : 'Pessoal'}
                    </Badge>
                  </dd>
                </div>

                <div>
                  <dt className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    {selectedAccount.origin === 'open_finance'
                      ? 'Última sincronização'
                      : 'Data de criação'}
                  </dt>
                  <dd className="mt-1 font-medium text-neutral-800">
                    {selectedAccount.origin === 'open_finance'
                      ? formatDateTime(selectedAccount.balance_synced_at)
                      : formatDate(selectedAccount.created_at)}
                  </dd>
                </div>
              </dl>

              <div>
                <p className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                  Descrição
                </p>
                <p className="mt-1 text-sm text-neutral-700 whitespace-pre-line">
                  {selectedAccount.description || 'Nenhuma descrição informada.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-50 border border-[#E3E9E4] text-xs text-neutral-500">
                O histórico de movimentações e a conciliação de saldos serão disponibilizados nas
                próximas etapas do FinGestão (Etapas 4 a 6).
              </div>
            </div>
          )
        )}
      </Modal>

      {/* Confirmação de Arquivamento */}
      <ConfirmDialog
        open={isArchiveOpen}
        onClose={() => setIsArchiveOpen(false)}
        onConfirm={handleConfirmArchive}
        variant="warning"
        title="Arquivar conta financeira?"
        description={
          selectedAccount
            ? `Tem certeza que deseja arquivar "${selectedAccount.name}"?`
            : 'Tem certeza que deseja arquivar esta conta?'
        }
        confirmText="Arquivar Conta"
        cancelText="Cancelar"
        loading={isArchiving}
      >
        <p className="text-xs text-neutral-600 leading-relaxed">
          Arquivar <strong>não exclui definitivamente</strong> a conta do sistema. Seus dados e
          saldo permanecem preservados, e você poderá consultá-la no filtro de contas arquivadas ou
          restaurá-la quando precisar.
        </p>
      </ConfirmDialog>

      {/* Confirmação de Restauração */}
      <ConfirmDialog
        open={isRestoreOpen}
        onClose={() => setIsRestoreOpen(false)}
        onConfirm={handleConfirmRestore}
        variant="info"
        title="Restaurar conta financeira?"
        description={
          selectedAccount
            ? `Deseja restaurar "${selectedAccount.name}" para o status ativo?`
            : 'Deseja restaurar esta conta para o status ativo?'
        }
        confirmText="Restaurar Conta"
        cancelText="Cancelar"
        loading={isRestoring}
      >
        <p className="text-xs text-neutral-600 leading-relaxed">
          A conta voltará a aparecer entre as contas ativas e seu saldo será novamente considerado
          no resumo do contexto {contextLabel.toLowerCase()}.
        </p>
      </ConfirmDialog>

      {/* Confirmação de Desconexão Open Finance */}
      <ConfirmDialog
        open={isDisconnectOpen}
        onClose={() => setIsDisconnectOpen(false)}
        onConfirm={handleConfirmDisconnect}
        variant="danger"
        title="Desconectar instituição financeira?"
        description={
          selectedConnection
            ? `Tem certeza que deseja desconectar "${selectedConnection.institution_name}"?`
            : 'Tem certeza que deseja desconectar esta instituição?'
        }
        confirmText="Desconectar"
        cancelText="Cancelar"
        loading={isDisconnecting}
      >
        <p className="text-xs text-neutral-600 leading-relaxed">
          A sincronização automática será interrompida e o vínculo será encerrado na Pluggy. Suas
          contas já importadas <strong>não serão excluídas</strong> e continuarão preservadas no
          FinGestão.
        </p>
      </ConfirmDialog>
    </PageContainer>
  );
}

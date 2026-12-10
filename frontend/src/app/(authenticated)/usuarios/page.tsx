'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { PageContainer, PageHeader } from '@/components/layout';
import { Card } from '@/components/data-display/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/data-display/Avatar';
import { Modal } from '@/components/overlays/Modal';
import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { Toast } from '@/components/feedback/Toast';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/feedback/Skeleton';
import {
  listUsers,
  createUser,
  updateUser,
  resetUserPassword,
  deleteUser,
  UsersApiError,
} from '@/services/users';
import { SystemUser, UserRole, CreateUserPayload, UpdateUserPayload } from '@/types';

// Opções de perfis permitidos
const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
  { value: 'admin', label: 'Administrador', description: 'Acesso total a gerenciamento de usuários e dados' },
  { value: 'manager', label: 'Gerente', description: 'Acesso gerencial e operacional estendido' },
  { value: 'volunteer', label: 'Voluntário', description: 'Acesso para operações e atendimentos' },
  { value: 'people', label: 'Cidadão / Usuário Padrão', description: 'Acesso básico aos recursos pessoais' },
];

export default function AdminUsuariosPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'master';

  // Estado da listagem
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [pages, setPages] = useState<number>(1);
  const [limit] = useState<number>(10);
  const [search, setSearch] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Estados dos modais
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);
  const [isResetPassOpen, setIsResetPassOpen] = useState<boolean>(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState<boolean>(false);

  // Usuário selecionado para ações
  const [selectedUser, setSelectedUser] = useState<SystemUser | null>(null);

  // Formulário de Criação
  const [createForm, setCreateForm] = useState<CreateUserPayload>({
    name: '',
    email: '',
    password: '',
    role: 'people',
    phone: '',
  });
  const [showCreatePass, setShowCreatePass] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Formulário de Edição
  const [editForm, setEditForm] = useState<UpdateUserPayload>({
    name: '',
    email: '',
    role: 'people',
    phone: '',
  });
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Formulário de Reset de Senha
  const [newPassword, setNewPassword] = useState<string>('');
  const [showResetPass, setShowResetPass] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Estado de Exclusão
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Toast de feedback
  const [toast, setToast] = useState<{
    visible: boolean;
    title: string;
    description?: string;
    variant: 'success' | 'error' | 'info';
  }>({
    visible: false,
    title: '',
    variant: 'info',
  });

  const showToast = useCallback(
    (title: string, description?: string, variant: 'success' | 'error' | 'info' = 'success') => {
      setToast({
        visible: true,
        title,
        description,
        variant,
      });
    },
    []
  );

  // Busca lista de usuários na API (usado em ações manuais de recarregar e após mutações)
  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const response = await listUsers({
        page,
        limit,
        search: search.trim() || undefined,
      });

      if (response && Array.isArray(response.data)) {
        setUsers(response.data);
        setTotal(response.total ?? response.data.length);
        setPages(response.pages ?? 1);
      } else {
        setUsers([]);
        setTotal(0);
      }
    } catch (err) {
      const msg = err instanceof UsersApiError ? err.message : 'Falha ao buscar usuários no servidor.';
      setFetchError(msg);
      showToast('Erro ao carregar dados', msg, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, showToast]);

  useEffect(() => {
    if (!isAdmin) return;
    let isMounted = true;

    listUsers({
      page,
      limit,
      search: search.trim() || undefined,
    })
      .then((response) => {
        if (!isMounted) return;
        if (response && Array.isArray(response.data)) {
          setUsers(response.data);
          setTotal(response.total ?? response.data.length);
          setPages(response.pages ?? 1);
        } else {
          setUsers([]);
          setTotal(0);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = err instanceof UsersApiError ? err.message : 'Falha ao buscar usuários no servidor.';
        setFetchError(msg);
        showToast('Erro ao carregar dados', msg, 'error');
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isAdmin, page, limit, search, showToast]);

  // Filtro local adicional por Role (além da busca por texto na API)
  const filteredUsers = useMemo(() => {
    if (roleFilter === 'all') return users;
    return users.filter((u) => u.role === roleFilter);
  }, [users, roleFilter]);

  // Estatísticas calculadas
  const stats = useMemo(() => {
    const totalCount = total;
    const adminCount = users.filter((u) => u.role === 'admin' || u.role === 'master').length;
    const managerVolunteerCount = users.filter((u) => u.role === 'manager' || u.role === 'volunteer').length;
    const peopleCount = users.filter((u) => u.role === 'people').length;

    return { totalCount, adminCount, managerVolunteerCount, peopleCount };
  }, [total, users]);

  // Manipulador de busca com submit
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  // Abrir Modal de Criação
  const handleOpenCreate = () => {
    setCreateForm({
      name: '',
      email: '',
      password: '',
      role: 'people',
      phone: '',
    });
    setCreateError(null);
    setShowCreatePass(false);
    setIsCreateOpen(true);
  };

  // Submeter Criação de Usuário
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!createForm.name || createForm.name.trim().length < 2) {
      setCreateError('O nome deve conter pelo menos 2 caracteres.');
      return;
    }
    if (!createForm.email || !createForm.email.includes('@')) {
      setCreateError('Informe um e-mail válido.');
      return;
    }
    if (!createForm.password || createForm.password.length < 6) {
      setCreateError('A senha deve conter no mínimo 6 caracteres.');
      return;
    }

    setIsCreating(true);
    try {
      const created = await createUser({
        ...createForm,
        name: createForm.name.trim(),
        email: createForm.email.trim().toLowerCase(),
        phone: createForm.phone?.trim() || undefined,
      });

      setIsCreateOpen(false);
      showToast('Usuário cadastrado com sucesso!', `A conta de ${created.name} foi criada.`);
      loadUsers();
    } catch (err) {
      const msg = err instanceof UsersApiError ? err.message : 'Não foi possível cadastrar o usuário.';
      setCreateError(msg);
    } finally {
      setIsCreating(false);
    }
  };

  // Abrir Modal de Edição
  const handleOpenEdit = (user: SystemUser) => {
    setSelectedUser(user);
    setEditForm({
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone || '',
    });
    setEditError(null);
    setIsEditOpen(true);
  };

  // Submeter Edição de Usuário
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setEditError(null);

    if (!editForm.name || editForm.name.trim().length < 2) {
      setEditError('O nome deve conter pelo menos 2 caracteres.');
      return;
    }

    setIsUpdating(true);
    try {
      const updated = await updateUser(selectedUser.id_code || selectedUser.id, {
        name: editForm.name.trim(),
        email: editForm.email?.trim().toLowerCase(),
        role: editForm.role,
        phone: editForm.phone?.trim() || undefined,
      });

      setIsEditOpen(false);
      showToast('Usuário atualizado com sucesso!', `Os dados de ${updated.name} foram salvos.`);
      loadUsers();
    } catch (err) {
      const msg = err instanceof UsersApiError ? err.message : 'Falha ao atualizar o usuário.';
      setEditError(msg);
    } finally {
      setIsUpdating(false);
    }
  };

  // Abrir Modal de Reset de Senha
  const handleOpenResetPassword = (user: SystemUser) => {
    setSelectedUser(user);
    setNewPassword('');
    setResetError(null);
    setShowResetPass(false);
    setIsResetPassOpen(true);
  };

  // Submeter Reset de Senha
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setResetError(null);

    if (!newPassword || newPassword.length < 6) {
      setResetError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    setIsResetting(true);
    try {
      await resetUserPassword(selectedUser.id_code, { password: newPassword });
      setIsResetPassOpen(false);
      showToast('Senha redefinida com sucesso!', `A nova senha de ${selectedUser.name} já está ativa.`);
    } catch (err) {
      const msg = err instanceof UsersApiError ? err.message : 'Não foi possível redefinir a senha.';
      setResetError(msg);
    } finally {
      setIsResetting(false);
    }
  };

  // Abrir Diálogo de Confirmação de Exclusão
  const handleOpenDelete = (user: SystemUser) => {
    setSelectedUser(user);
    setDeleteError(null);
    setIsDeleteOpen(true);
  };

  // Verifica de forma segura se um usuário da lista é o usuário autenticado
  const isSameAsCurrentUser = (targetUser: SystemUser): boolean => {
    if (!currentUser) return false;
    if (currentUser.id_code && targetUser.id_code) {
      return currentUser.id_code === targetUser.id_code;
    }
    if (currentUser.id !== undefined && targetUser.id !== undefined) {
      return currentUser.id === targetUser.id;
    }
    if (currentUser.email && targetUser.email) {
      return currentUser.email.trim().toLowerCase() === targetUser.email.trim().toLowerCase();
    }
    return false;
  };

  // Confirmar Exclusão de Usuário
  const handleConfirmDelete = async () => {
    if (!selectedUser) return;
    setDeleteError(null);

    // Verificação de segurança local (redundante com a proteção do backend)
    if (isSameAsCurrentUser(selectedUser)) {
      setDeleteError('Operação cancelada: você não pode excluir a sua própria conta.');
      return;
    }

    setIsDeleting(true);
    try {
      await deleteUser(selectedUser.id_code || selectedUser.id);
      setIsDeleteOpen(false);
      showToast('Usuário excluído com sucesso!', `A conta de ${selectedUser.name} foi removida.`);
      loadUsers();
    } catch (err) {
      const msg = err instanceof UsersApiError ? err.message : 'Falha ao excluir o usuário.';
      setDeleteError(msg);
      showToast('Erro ao excluir', msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Abrir Detalhes
  const handleOpenDetails = (user: SystemUser) => {
    setSelectedUser(user);
    setIsDetailsOpen(true);
  };

  // Renderizador de Badge por Role
  const renderRoleBadge = (role: UserRole | string) => {
    switch (role) {
      case 'master':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
            <svg className="w-3 h-3 text-purple-600" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 2a1 1 0 0 1 .832.445l4.5 6.5A1 1 0 0 1 14.5 10.5h-9a1 1 0 0 1-.832-1.555l4.5-6.5A1 1 0 0 1 10 2ZM5.12 12h9.76a1 1 0 0 1 .98 1.2l-1 5A1 1 0 0 1 13.88 19H6.12a1 1 0 0 1-.98-.8l-1-5A1 1 0 0 1 5.12 12Z" clipRule="evenodd" />
            </svg>
            Super Admin
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E8F5EC] text-[#1F6B43] border border-[#2E9658]/30">
            <svg className="w-3 h-3 text-[#2E9658]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
            </svg>
            Administrador
          </span>
        );
      case 'manager':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            Gerente
          </span>
        );
      case 'volunteer':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            Voluntário
          </span>
        );
      case 'people':
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-200">
            Cidadão
          </span>
        );
    }
  };

  // Se o usuário não tiver permissão de Admin/Master
  if (!isAdmin) {
    return (
      <PageContainer>
        <div className="max-w-xl mx-auto mt-12 p-8 bg-white border border-red-200 rounded-3xl shadow-sm text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-neutral-900 mb-2">Acesso Restrito</h1>
          <p className="text-sm text-neutral-600 mb-6 leading-relaxed">
            Esta área é exclusiva para Administradores do sistema. Seu perfil atual (<strong>{currentUser?.role || 'padrão'}</strong>) não possui permissão para acessar o controle de usuários.
          </p>
          <Link href="/dashboard">
            <Button variant="primary">
              Voltar ao Dashboard
            </Button>
          </Link>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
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
        title="Controle de Usuários"
        description="Painel administrativo de contas: crie novos usuários com perfis específicos, visualize dados cadastrais, redefina senhas e gerencie exclusões."
        badge="Painel Administrativo"
        badgeVariant="success"
        breadcrumbs={[
          { label: 'Painel', href: '/dashboard' },
          { label: 'Administração' },
          { label: 'Usuários' },
        ]}
        actions={
          <Button
            variant="primary"
            size="md"
            onClick={handleOpenCreate}
            className="!bg-[#2E9658] hover:!bg-[#1F6B43] shadow-sm flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M18 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0ZM3 19.235v-.11a6.375 6.375 0 0 1 12.75 0v.109A12.318 12.318 0 0 1 9.374 21c-2.331 0-4.512-.645-6.374-1.766Z" />
            </svg>
            <span>Novo Usuário</span>
          </Button>
        }
      />

      {/* Cartões de Indicadores / Estatísticas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Total de Usuários
            </span>
            <div className="w-8 h-8 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
              </svg>
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2 tracking-tight">
            {total}
          </p>
          <span className="text-[11px] text-neutral-400">Registrados na base de dados</span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Administradores
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#E8F5EC] text-[#2E9658] flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
              </svg>
            </div>
          </div>
          <p className="text-2xl font-bold text-[#1F6B43] mt-2 tracking-tight">
            {stats.adminCount}
          </p>
          <span className="text-[11px] text-[#2E9658]">Acesso administrativo total</span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Gerentes & Voluntários
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
              </svg>
            </div>
          </div>
          <p className="text-2xl font-bold text-blue-800 mt-2 tracking-tight">
            {stats.managerVolunteerCount}
          </p>
          <span className="text-[11px] text-blue-600">Acesso operacional intermediário</span>
        </Card>

        <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Cidadãos (People)
            </span>
            <div className="w-8 h-8 rounded-xl bg-neutral-100 text-neutral-600 flex items-center justify-center">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
              </svg>
            </div>
          </div>
          <p className="text-2xl font-bold text-neutral-900 mt-2 tracking-tight">
            {stats.peopleCount}
          </p>
          <span className="text-[11px] text-neutral-400">Usuários cadastrados no portal</span>
        </Card>
      </div>

      {/* Barra de Filtros e Busca */}
      <Card padding="md" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs mb-6">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Formulário de Busca */}
          <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2 max-w-lg">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                </svg>
              </div>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por nome ou e-mail..."
                className="w-full pl-10 pr-9 py-2 text-sm bg-neutral-50/60 border border-[#E3E9E4] rounded-xl text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#2E9658] focus:bg-white transition-all"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-400 hover:text-neutral-600"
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

          {/* Filtro por Perfil e Atualizar */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="filter-role" className="text-xs font-semibold text-neutral-500 whitespace-nowrap">
                Perfil:
              </label>
              <select
                id="filter-role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="text-xs font-medium bg-neutral-50 border border-[#E3E9E4] rounded-xl px-3 py-2 text-neutral-700 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
              >
                <option value="all">Todos os perfis</option>
                <option value="admin">Administrador</option>
                <option value="manager">Gerente</option>
                <option value="volunteer">Voluntário</option>
                <option value="people">Cidadão</option>
                <option value="master">Super Admin (Master)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={loadUsers}
              disabled={isLoading}
              className="p-2 text-neutral-500 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-xl border border-[#E3E9E4] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E9658]"
              title="Recarregar lista"
            >
              <svg
                className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#2E9658]' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
            </button>
          </div>
        </div>
      </Card>

      {/* Tabela de Usuários */}
      <Card padding="none" className="bg-white border border-[#E3E9E4] rounded-2xl shadow-xs overflow-hidden mb-6">
        {fetchError && !isLoading && (
          <div className="p-6">
            <ErrorState
              title="Falha ao carregar usuários"
              description={fetchError}
              onRetry={loadUsers}
            />
          </div>
        )}

        {!fetchError && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3E9E4] bg-neutral-50/70 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                  <th scope="col" className="px-5 py-3.5">Usuário</th>
                  <th scope="col" className="px-5 py-3.5">Perfil</th>
                  <th scope="col" className="px-5 py-3.5 hidden md:table-cell">Identificador (UUID)</th>
                  <th scope="col" className="px-5 py-3.5 hidden lg:table-cell">Telefone</th>
                  <th scope="col" className="px-5 py-3.5 hidden sm:table-cell">Cadastro</th>
                  <th scope="col" className="px-5 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E9E4] text-sm">
                {isLoading && (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={`skel-${i}`}>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <Skeleton width="36px" height="36px" variant="circular" />
                          <div className="space-y-1.5">
                            <Skeleton width="140px" height="14px" />
                            <Skeleton width="180px" height="11px" />
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4"><Skeleton width="90px" height="22px" variant="rectangular" /></td>
                      <td className="px-5 py-4 hidden md:table-cell"><Skeleton width="120px" height="14px" /></td>
                      <td className="px-5 py-4 hidden lg:table-cell"><Skeleton width="100px" height="14px" /></td>
                      <td className="px-5 py-4 hidden sm:table-cell"><Skeleton width="80px" height="14px" /></td>
                      <td className="px-5 py-4 text-right"><Skeleton width="110px" height="28px" variant="rectangular" /></td>
                    </tr>
                  ))
                )}

                {!isLoading && filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 px-4">
                      <EmptyState
                        title="Nenhum usuário encontrado"
                        description={
                          search
                            ? `Nenhum registro corresponde ao termo "${search}".`
                            : 'Ainda não há usuários cadastrados com esse perfil.'
                        }
                        action={
                          search ? (
                            <Button variant="secondary" size="sm" onClick={handleClearSearch}>
                              Limpar pesquisa
                            </Button>
                          ) : (
                            <Button variant="primary" size="sm" onClick={handleOpenCreate} className="!bg-[#2E9658]">
                              Cadastrar primeiro usuário
                            </Button>
                          )
                        }
                      />
                    </td>
                  </tr>
                )}

                {!isLoading && filteredUsers.map((userItem) => {
                  const isCurrent = isSameAsCurrentUser(userItem);
                  const formattedDate = userItem.created_at
                    ? new Date(userItem.created_at).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })
                    : '—';

                  return (
                    <tr
                      key={userItem.id_code || userItem.id}
                      className="hover:bg-neutral-50/70 transition-colors group"
                    >
                      {/* Nome e E-mail */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <Avatar
                            alt={userItem.name}
                            size="md"
                            src={userItem.avatar_url || undefined}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-neutral-900 truncate max-w-[200px] sm:max-w-[260px]">
                                {userItem.name}
                              </p>
                              {isCurrent && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-600">
                                  Você
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-500 truncate max-w-[220px]">
                              {userItem.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Perfil */}
                      <td className="px-5 py-4 whitespace-nowrap">
                        {renderRoleBadge(userItem.role)}
                      </td>

                      {/* UUID */}
                      <td className="px-5 py-4 hidden md:table-cell text-xs font-mono text-neutral-500">
                        <button
                          type="button"
                          onClick={() => {
                            if (userItem.id_code) {
                              navigator.clipboard.writeText(userItem.id_code);
                              showToast('UUID copiado!', 'O identificador público foi copiado para sua área de transferência.');
                            }
                          }}
                          className="hover:text-neutral-800 hover:bg-neutral-100 px-2 py-1 rounded transition-colors group/copy flex items-center gap-1.5"
                          title="Clique para copiar UUID"
                        >
                          <span className="truncate max-w-[130px]">
                            {userItem.id_code ? `${userItem.id_code.slice(0, 8)}...` : `ID #${userItem.id}`}
                          </span>
                          <svg className="w-3.5 h-3.5 opacity-40 group-hover/copy:opacity-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" />
                          </svg>
                        </button>
                      </td>

                      {/* Telefone */}
                      <td className="px-5 py-4 hidden lg:table-cell text-xs text-neutral-600 whitespace-nowrap">
                        {userItem.phone || '—'}
                      </td>

                      {/* Data de Cadastro */}
                      <td className="px-5 py-4 hidden sm:table-cell text-xs text-neutral-500 whitespace-nowrap">
                        {formattedDate}
                      </td>

                      {/* Ações */}
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {/* Ver Detalhes */}
                          <button
                            type="button"
                            onClick={() => handleOpenDetails(userItem)}
                            className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
                            title="Ver detalhes cadastrais"
                            aria-label={`Ver detalhes de ${userItem.name}`}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                          </button>

                          {/* Editar */}
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(userItem)}
                            className="p-1.5 text-neutral-400 hover:text-[#1F6B43] hover:bg-[#E8F5EC] rounded-lg transition-colors"
                            title="Editar usuário"
                            aria-label={`Editar ${userItem.name}`}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                            </svg>
                          </button>

                          {/* Redefinir Senha */}
                          <button
                            type="button"
                            onClick={() => handleOpenResetPassword(userItem)}
                            className="p-1.5 text-neutral-400 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Redefinir senha de acesso"
                            aria-label={`Redefinir senha de ${userItem.name}`}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
                            </svg>
                          </button>

                          {/* Excluir (Desabilitado se for a própria conta) */}
                          <button
                            type="button"
                            onClick={() => handleOpenDelete(userItem)}
                            disabled={isCurrent}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isCurrent
                                ? 'text-neutral-200 cursor-not-allowed'
                                : 'text-neutral-400 hover:text-red-600 hover:bg-red-50'
                            }`}
                            title={isCurrent ? 'Não é possível excluir sua própria conta' : 'Excluir usuário'}
                            aria-label={`Excluir ${userItem.name}`}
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
        )}

        {/* Rodapé de Paginação */}
        {!fetchError && users.length > 0 && (
          <div className="px-5 py-3 border-t border-[#E3E9E4] bg-neutral-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500">
            <p>
              Mostrando <strong className="text-neutral-800">{filteredUsers.length}</strong> de <strong className="text-neutral-800">{total}</strong> usuários
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="border-[#E3E9E4] !text-xs !py-1 !px-2.5"
              >
                Anterior
              </Button>
              <span className="font-semibold text-neutral-700 px-1">
                {page} / {pages || 1}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pages || isLoading}
                onClick={() => setPage((p) => p + 1)}
                className="border-[#E3E9E4] !text-xs !py-1 !px-2.5"
              >
                Próxima
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* ======================================================== */}
      {/* MODAL 1: CRIAR NOVO USUÁRIO                              */}
      {/* ======================================================== */}
      <Modal
        open={isCreateOpen}
        onClose={() => !isCreating && setIsCreateOpen(false)}
        title="Cadastrar Novo Usuário"
        description="Preencha os dados do novo usuário para integrá-lo com o perfil de permissão adequado."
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
              onClick={handleCreateSubmit}
              loading={isCreating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Cadastrar Usuário
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
              </svg>
              <span>{createError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Nome Completo <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              placeholder="Ex.: Maria Souza"
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              E-mail de Acesso <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              value={createForm.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              placeholder="email@exemplo.com"
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Senha Provisória (Mínimo 6 dígitos) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showCreatePass ? 'text' : 'password'}
                required
                minLength={6}
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                placeholder="••••••••"
                className="w-full pl-3.5 pr-10 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
              />
              <button
                type="button"
                onClick={() => setShowCreatePass(!showCreatePass)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-400 hover:text-neutral-600"
              >
                {showCreatePass ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Perfil de Permissão (Role) <span className="text-red-500">*</span>
            </label>
            <select
              value={createForm.role}
              onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })}
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Telefone / Contato (Opcional)
            </label>
            <input
              type="text"
              value={createForm.phone || ''}
              onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
              placeholder="Ex.: (11) 98765-4321"
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 2: EDITAR USUÁRIO                                  */}
      {/* ======================================================== */}
      <Modal
        open={isEditOpen}
        onClose={() => !isUpdating && setIsEditOpen(false)}
        title="Editar Dados do Usuário"
        description={`Atualize os dados e o perfil de acesso de ${selectedUser?.name || 'usuário'}.`}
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
              onClick={handleEditSubmit}
              loading={isUpdating}
              className="!bg-[#2E9658] hover:!bg-[#1F6B43]"
            >
              Salvar Alterações
            </Button>
          </>
        }
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
              </svg>
              <span>{editError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Nome Completo <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              E-mail de Acesso <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Perfil de Acesso
            </label>
            <select
              value={editForm.role}
              onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.description}
                </option>
              ))}
              {selectedUser?.role === 'master' && (
                <option value="master">Super Admin (Master)</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Telefone
            </label>
            <input
              type="text"
              value={editForm.phone || ''}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              placeholder="Ex.: (11) 98765-4321"
              className="w-full px-3.5 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#2E9658]"
            />
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 3: REDEFINIR SENHA                                 */}
      {/* ======================================================== */}
      <Modal
        open={isResetPassOpen}
        onClose={() => !isResetting && setIsResetPassOpen(false)}
        title="Redefinir Senha de Usuário"
        description={`Defina uma nova senha para o usuário ${selectedUser?.name}.`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setIsResetPassOpen(false)}
              disabled={isResetting}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={handleResetPasswordSubmit}
              loading={isResetting}
              className="!bg-amber-600 hover:!bg-amber-700"
            >
              Salvar Nova Senha
            </Button>
          </>
        }
      >
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 text-xs">
            <p className="font-semibold text-neutral-800">{selectedUser?.name}</p>
            <p className="text-neutral-500">{selectedUser?.email}</p>
          </div>

          {resetError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
              {resetError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Nova Senha (Mínimo 6 caracteres) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showResetPass ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Digite a nova senha..."
                className="w-full pl-3.5 pr-10 py-2 text-sm bg-white border border-[#E3E9E4] rounded-xl text-neutral-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowResetPass(!showResetPass)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-400 hover:text-neutral-600"
              >
                {showResetPass ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  </svg>
                )}
              </button>
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              A nova senha entrará em vigor imediatamente. O usuário precisará usar essa senha no próximo login.
            </p>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 4: DETALHES CADASTRAIS                             */}
      {/* ======================================================== */}
      <Modal
        open={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        title="Detalhes do Usuário"
        size="md"
        footer={
          <Button variant="secondary" onClick={() => setIsDetailsOpen(false)}>
            Fechar
          </Button>
        }
      >
        {selectedUser && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-neutral-50 border border-neutral-100">
              <Avatar alt={selectedUser.name} size="lg" src={selectedUser.avatar_url || undefined} />
              <div>
                <h3 className="font-bold text-neutral-900 text-base">{selectedUser.name}</h3>
                <p className="text-xs text-neutral-500">{selectedUser.email}</p>
                <div className="mt-1.5">{renderRoleBadge(selectedUser.role)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  ID Interno
                </span>
                <span className="font-mono text-neutral-800">#{selectedUser.id}</span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  UUID Público (id_code)
                </span>
                <span className="font-mono text-neutral-800 text-[11px] truncate block" title={selectedUser.id_code}>
                  {selectedUser.id_code || '—'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  Telefone
                </span>
                <span className="text-neutral-800">{selectedUser.phone || 'Não informado'}</span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  Status
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {selectedUser.status || 'Ativo'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  Data de Criação
                </span>
                <span className="text-neutral-800">
                  {selectedUser.created_at
                    ? new Date(selectedUser.created_at).toLocaleString('pt-BR')
                    : '—'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-0.5">
                  Última Atualização
                </span>
                <span className="text-neutral-800">
                  {selectedUser.updated_at
                    ? new Date(selectedUser.updated_at).toLocaleString('pt-BR')
                    : '—'}
                </span>
              </div>
            </div>

            {selectedUser.plan && (
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-100 text-xs">
                <span className="font-semibold text-neutral-400 uppercase tracking-wider block mb-1">
                  Plano Vinculado
                </span>
                <p className="font-semibold text-neutral-900">{selectedUser.plan.name}</p>
                {selectedUser.plan.description && (
                  <p className="text-neutral-500 mt-0.5">{selectedUser.plan.description}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* DIÁLOGO 5: EXCLUSÃO DE USUÁRIO                           */}
      {/* ======================================================== */}
      <ConfirmDialog
        open={isDeleteOpen}
        onClose={() => !isDeleting && setIsDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Excluir Usuário"
        description={`Tem certeza que deseja excluir a conta de ${selectedUser?.name}?`}
        confirmText="Sim, excluir conta"
        cancelText="Cancelar"
        variant="danger"
        loading={isDeleting}
      >
        <div className="space-y-2 text-xs">
          <p className="text-red-700 bg-red-50 p-2.5 rounded-xl border border-red-200">
            ⚠️ <strong>Atenção:</strong> Esta ação é irreversível. Todos os dados associados a esta conta serão removidos do banco de dados.
          </p>
          {deleteError && (
            <p className="text-red-600 font-semibold">{deleteError}</p>
          )}
        </div>
      </ConfirmDialog>
    </PageContainer>
  );
}

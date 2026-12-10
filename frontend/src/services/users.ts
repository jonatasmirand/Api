import {
  CreateUserPayload,
  ResetPasswordPayload,
  SystemUser,
  UpdateUserPayload,
  UsersListResponse,
  ValidationErrorDetail,
} from '@/types';
import { getStoredAuth } from './auth';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class UsersApiError extends Error {
  status?: number;
  details?: ValidationErrorDetail[];

  constructor(message: string, status?: number, details?: ValidationErrorDetail[]) {
    super(message);
    this.name = 'UsersApiError';
    this.status = status;
    this.details = details;
  }
}

function getAuthHeader(): Record<string, string> {
  const { token } = getStoredAuth();
  if (!token) {
    throw new UsersApiError('Sessão expirada ou não autenticada. Faça login novamente.', 401);
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Lista usuários de forma paginada com suporte a pesquisa por nome/email.
 * Endpoint: GET /api/v1/users
 */
export async function listUsers(params?: {
  page?: number;
  limit?: number;
  search?: string;
}): Promise<UsersListResponse> {
  const query = new URLSearchParams();
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));
  if (params?.search && params.search.trim()) query.append('search', params.search.trim());

  const url = `${API_BASE_URL}/users${query.toString() ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao buscar usuários. Verifique se o servidor está ativo.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new UsersApiError(
      data?.message || `Erro ao carregar usuários (${response.status})`,
      response.status,
      data?.details
    );
  }

  return data as UsersListResponse;
}

/**
 * Obtém detalhes de um usuário por ID ou id_code (UUID).
 * Endpoint: GET /api/v1/users/:id
 */
export async function getUserById(id: string | number): Promise<SystemUser> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/users/${encodeURIComponent(String(id))}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao buscar usuário.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new UsersApiError(
      data?.message || `Usuário não encontrado (${response.status})`,
      response.status
    );
  }

  return data?.data?.user as SystemUser;
}

/**
 * Cria um novo usuário com role definida pelo administrador.
 * Endpoint: POST /api/v1/users
 */
export async function createUser(payload: CreateUserPayload): Promise<SystemUser> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao criar usuário.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 409) {
      throw new UsersApiError('Este endereço de e-mail já está em uso por outro usuário.', 409);
    }

    if (data?.details && Array.isArray(data.details)) {
      const messages = data.details.map((d: ValidationErrorDetail) => d.msg).join(' | ');
      throw new UsersApiError(messages || data.message || 'Dados inválidos.', response.status, data.details);
    }

    throw new UsersApiError(
      data?.message || `Erro ao criar usuário (${response.status})`,
      response.status
    );
  }

  return (data?.data?.user || data?.data) as SystemUser;
}

/**
 * Atualiza dados de um usuário pelo Administrador.
 * Endpoint: PUT /api/v1/users/:id
 */
export async function updateUser(id: string | number, payload: UpdateUserPayload): Promise<SystemUser> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/users/${encodeURIComponent(String(id))}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao atualizar usuário.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (data?.details && Array.isArray(data.details)) {
      const messages = data.details.map((d: ValidationErrorDetail) => d.msg).join(' | ');
      throw new UsersApiError(messages || data.message || 'Dados inválidos.', response.status, data.details);
    }

    throw new UsersApiError(
      data?.message || `Erro ao atualizar usuário (${response.status})`,
      response.status
    );
  }

  return (data?.data?.user || data?.data) as SystemUser;
}

/**
 * Redefine a senha de um usuário via endpoint administrativo com id_code.
 * Endpoint: POST /api/v1/users/:id_code/reset-password
 */
export async function resetUserPassword(idCode: string, payload: ResetPasswordPayload): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/users/${encodeURIComponent(idCode)}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao redefinir senha.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (data?.details && Array.isArray(data.details)) {
      const messages = data.details.map((d: ValidationErrorDetail) => d.msg).join(' | ');
      throw new UsersApiError(messages || data.message || 'Senha inválida.', response.status, data.details);
    }

    throw new UsersApiError(
      data?.message || `Erro ao redefinir senha (${response.status})`,
      response.status
    );
  }
}

/**
 * Exclui um usuário da base pelo Administrador.
 * Endpoint: DELETE /api/v1/users/:id
 */
export async function deleteUser(id: string | number): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/users/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
      },
    });
  } catch (err) {
    throw new UsersApiError('Erro de conexão ao excluir usuário.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 400 && data?.error === 'Cannot delete self') {
      throw new UsersApiError('Você não pode excluir sua própria conta de administrador.', 400);
    }

    throw new UsersApiError(
      data?.message || `Erro ao excluir usuário (${response.status})`,
      response.status
    );
  }
}

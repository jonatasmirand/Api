export type UserRole = 'master' | 'admin' | 'manager' | 'volunteer' | 'people';

export interface SystemUser {
  id: number;
  id_code: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  status?: string;
  avatar_url?: string | null;
  birth_date?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip_code?: string | null;
  plan_id?: number | null;
  plan?: {
    id?: number;
    name?: string;
    description?: string;
    price?: number;
  } | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  phone?: string;
  plan_id?: number;
}

export interface UpdateUserPayload {
  name?: string;
  email?: string;
  role?: UserRole;
  phone?: string;
  status?: string;
  plan_id?: number;
}

export interface ResetPasswordPayload {
  password: string;
}

export interface UsersListResponse {
  success: boolean;
  total: number;
  page: number;
  pages: number;
  data: SystemUser[];
}

export type Role =
  | 'ADMIN'
  | 'CONTROLLER'
  | 'LOGISTICS_OPERATOR'
  | 'SUPERVISOR'
  | 'TRANSPORT_COMPANY'
  | 'DRIVER'
  | 'INDIVIDUAL_CARRIER';

export type User = {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  role: Role;
  status: string;
  companyId?: string | null;
  company?: { id: string; name: string } | null;
  createdAt?: string;
};

export type ApiResponse<T> = {
  success: boolean;
  data: T;
  message: string;
  errors: unknown[];
};

export type Paginated<T> = {
  items: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
};

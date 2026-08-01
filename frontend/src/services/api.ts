import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiResponse } from '@/types';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('tcs_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export class ApiError extends Error {
  status?: number;
  errors: unknown[];

  constructor(message: string, status?: number, errors: unknown[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

function toApiError(error: AxiosError): ApiError {
  const body = error.response?.data as
    | { message?: string | string[]; errors?: unknown[] }
    | undefined;
  const raw = body?.message;
  const message = Array.isArray(raw)
    ? raw.join(', ')
    : raw ||
      (Array.isArray(body?.errors) && body.errors.length
        ? body.errors.join(', ')
        : error.message);
  return new ApiError(message, error.response?.status, body?.errors ?? []);
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('tcs_refresh_token');
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post<
      ApiResponse<{ accessToken: string; refreshToken: string }>
    >(`${import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1'}/auth/refresh`, {
      refreshToken,
    });
    localStorage.setItem('tcs_access_token', data.data.accessToken);
    localStorage.setItem('tcs_refresh_token', data.data.refreshToken);
    return data.data.accessToken;
  } catch {
    localStorage.removeItem('tcs_access_token');
    localStorage.removeItem('tcs_refresh_token');
    return null;
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };
    if (error.response?.status === 401 && original && !original._retry) {
      original._retry = true;
      refreshing = refreshing ?? refreshAccessToken();
      const token = await refreshing;
      refreshing = null;
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
      window.location.href = '/login';
    }
    return Promise.reject(toApiError(error));
  },
);

export default api;

export function unwrap<T>(payload: ApiResponse<T>): T {
  if (!payload.success) {
    throw new Error(payload.message || 'Request failed');
  }
  return payload.data;
}

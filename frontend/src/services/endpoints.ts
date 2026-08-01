import api, { unwrap } from './api';
import type { ApiResponse, Paginated, User } from '@/types';

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await api.post<
      ApiResponse<{ user: User; accessToken: string; refreshToken: string }>
    >('/auth/login', { email, password });
    return unwrap(data);
  },
  me: async () => {
    const { data } = await api.get<ApiResponse<User>>('/auth/me');
    return unwrap(data);
  },
  logout: async (refreshToken: string) => {
    const { data } = await api.post<ApiResponse<{ loggedOut: boolean }>>(
      '/auth/logout',
      { refreshToken },
    );
    return unwrap(data);
  },
};

export const usersApi = {
  list: async (params?: Record<string, string | number>) => {
    const { data } = await api.get<ApiResponse<Paginated<User>>>('/users', {
      params,
    });
    return unwrap(data);
  },
  create: async (body: Record<string, unknown>) => {
    const { data } = await api.post<ApiResponse<User>>('/users', body);
    return unwrap(data);
  },
  update: async (id: string, body: Record<string, unknown>) => {
    const { data } = await api.patch<ApiResponse<User>>(`/users/${id}`, body);
    return unwrap(data);
  },
  remove: async (id: string) => {
    const { data } = await api.delete<ApiResponse<{ deleted: boolean }>>(
      `/users/${id}`,
    );
    return unwrap(data);
  },
};

export const companiesApi = {
  list: async (params?: Record<string, string | number>) => {
    const { data } = await api.get<ApiResponse<Paginated<Record<string, unknown>>>>(
      '/companies',
      { params },
    );
    return unwrap(data);
  },
  create: async (body: Record<string, unknown>) => {
    const { data } = await api.post('/companies', body);
    return unwrap(data as ApiResponse<unknown>);
  },
  update: async (id: string, body: Record<string, unknown>) => {
    const { data } = await api.patch(`/companies/${id}`, body);
    return unwrap(data as ApiResponse<unknown>);
  },
  remove: async (id: string) => {
    const { data } = await api.delete(`/companies/${id}`);
    return unwrap(data as ApiResponse<unknown>);
  },
};

export const vehiclesApi = {
  list: async (params?: Record<string, string | number | boolean>) => {
    const { data } = await api.get('/vehicles', { params });
    return unwrap(data as ApiResponse<Paginated<Record<string, unknown>>>);
  },
  get: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  history: async (
    id: string,
    params?: Record<string, string | number | undefined>,
  ) => {
    const { data } = await api.get(`/vehicles/${id}/history`, { params });
    return unwrap(data as ApiResponse<Paginated<Record<string, unknown>>>);
  },
  historyByPlate: async (
    plate: string,
    params?: Record<string, string | number | undefined>,
  ) => {
    const { data } = await api.get(
      `/vehicles/by-plate/${encodeURIComponent(plate)}/history`,
      { params },
    );
    return unwrap(data as ApiResponse<Paginated<Record<string, unknown>>>);
  },
  permits: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}/permits`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  documents: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}/transport-documents`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  queueHistory: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}/queue-history`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  allocations: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}/allocations`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  summary: async (id: string) => {
    const { data } = await api.get(`/vehicles/${id}/operational-summary`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  create: async (body: Record<string, unknown>) => {
    const { data } = await api.post('/vehicles', body);
    return unwrap(data as ApiResponse<unknown>);
  },
  update: async (id: string, body: Record<string, unknown>) => {
    const { data } = await api.patch(`/vehicles/${id}`, body);
    return unwrap(data as ApiResponse<unknown>);
  },
  remove: async (id: string) => {
    const { data } = await api.delete(`/vehicles/${id}`);
    return unwrap(data as ApiResponse<unknown>);
  },
};

export const dashboardApi = {
  operations: async (params?: Record<string, string | undefined>) => {
    const { data } = await api.get('/dashboard/operations', { params });
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
};

function workspaceGet(path: string) {
  return async () => {
    const { data } = await api.get(path);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  };
}

export const companyWorkspaceApi = {
  workspace: workspaceGet('/companies/me/workspace'),
  drivers: workspaceGet('/companies/me/drivers'),
  vehicles: workspaceGet('/companies/me/vehicles'),
  cases: workspaceGet('/companies/me/cases'),
  permits: workspaceGet('/companies/me/permits'),
  documents: workspaceGet('/companies/me/documents'),
  history: workspaceGet('/companies/me/history'),
};

export const driverWorkspaceApi = {
  workspace: workspaceGet('/drivers/me/workspace'),
  assignments: workspaceGet('/drivers/me/assignments'),
  permits: workspaceGet('/drivers/me/permits'),
  documents: workspaceGet('/drivers/me/documents'),
  history: workspaceGet('/drivers/me/history'),
};

export const individualWorkspaceApi = {
  workspace: workspaceGet('/individual-carriers/me/workspace'),
  vehicles: workspaceGet('/individual-carriers/me/vehicles'),
  cases: workspaceGet('/individual-carriers/me/cases'),
  queue: workspaceGet('/individual-carriers/me/queue'),
  permits: workspaceGet('/individual-carriers/me/permits'),
  documents: workspaceGet('/individual-carriers/me/documents'),
  history: workspaceGet('/individual-carriers/me/history'),
};

export type CargoCategory = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  description?: string | null;
  isActive?: boolean;
};

export type CargoRecommendation = {
  cargoCategoryId: string;
  code: string;
  nameEn: string;
  nameAr: string;
  allowedVehicleTypes: string[];
  allowedTrailerBodyTypes: string[];
  requireHazardous: boolean;
  requireLiquid: boolean;
  requireRefrigerated: boolean;
  requireOversized: boolean;
  requireTrailerBody: boolean;
  warnings: string[];
};

export const cargoCategoriesApi = {
  list: async () => {
    const { data } = await api.get('/cargo-categories');
    return unwrap(data as ApiResponse<CargoCategory[]>);
  },
  get: async (id: string) => {
    const { data } = await api.get(`/cargo-categories/${id}`);
    return unwrap(data as ApiResponse<CargoCategory>);
  },
  recommendations: async (id: string) => {
    const { data } = await api.get(`/cargo-categories/${id}/recommendations`);
    return unwrap(data as ApiResponse<CargoRecommendation>);
  },
};

export const requestsApi = {
  list: async (params?: Record<string, string | number | boolean>) => {
    const { data } = await api.get('/transport-requests', { params });
    return unwrap(data as ApiResponse<Paginated<Record<string, unknown>>>);
  },
  get: async (id: string) => {
    const { data } = await api.get(`/transport-requests/${id}`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  create: async (body: Record<string, unknown>) => {
    const { data } = await api.post('/transport-requests', body);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  update: async (id: string, body: Record<string, unknown>) => {
    const { data } = await api.patch(`/transport-requests/${id}`, body);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  submit: async (id: string) => {
    const { data } = await api.post(`/transport-requests/${id}/submit`);
    return unwrap(data as ApiResponse<unknown>);
  },
  startReview: async (id: string) => {
    const { data } = await api.post(`/transport-requests/${id}/start-review`);
    return unwrap(data as ApiResponse<unknown>);
  },
  approve: async (id: string) => {
    const { data } = await api.post(`/transport-requests/${id}/approve`);
    return unwrap(data as ApiResponse<unknown>);
  },
  reject: async (id: string, reason: string) => {
    const { data } = await api.post(`/transport-requests/${id}/reject`, {
      reason,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  returnForRevision: async (id: string, body?: { note?: string; reason?: string }) => {
    const { data } = await api.post(
      `/transport-requests/${id}/return-to-draft`,
      body || {},
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  cancel: async (id: string) => {
    const { data } = await api.post(`/transport-requests/${id}/cancel`);
    return unwrap(data as ApiResponse<unknown>);
  },
  listAttachments: async (id: string) => {
    const { data } = await api.get(`/transport-requests/${id}/attachments`);
    return unwrap(data as ApiResponse<unknown[]>);
  },
  addAttachment: async (
    id: string,
    body: { fileId: string; documentType: string; notes?: string },
  ) => {
    const { data } = await api.post(
      `/transport-requests/${id}/attachments`,
      body,
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  stats: async () => {
    const { data } = await api.get('/transport-requests/dashboard/stats');
    return unwrap(data as ApiResponse<Record<string, number>>);
  },
};

export type QueueArchiveParams = {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
  plate?: string;
  trailerPlate?: string;
  cargo?: string;
  caseNumber?: string;
  permitNumber?: string;
  documentNumber?: string;
  dateFrom?: string;
  dateTo?: string;
  terminalDateFrom?: string;
  terminalDateTo?: string;
  companyId?: string;
  vehicleType?: string;
};

export type QueueOperationsBoardParams = {
  q?: string;
  plate?: string;
  trailerPlate?: string;
  driver?: string;
  companyId?: string;
  vehicleType?: string;
  cargoCategoryId?: string;
  status?: string;
  permitStatus?: string;
  documentStatus?: string;
  loadingLocation?: string;
  waitingMinMinutes?: number;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

export const queueApi = {
  availablePermits: async () => {
    const { data } = await api.get('/queue/available-permits');
    return unwrap(data as ApiResponse<Record<string, unknown>[]>);
  },
  depth: async () => {
    const { data } = await api.get('/queue/depth');
    return unwrap(
      data as ApiResponse<Array<{ vehicleType: string; depth: number }>>,
    );
  },
  position: async (vehicleId: string) => {
    const { data } = await api.get(`/queue/position/${vehicleId}`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  enroll: async (vehicleId: string) => {
    const { data } = await api.post('/queue/enroll', { vehicleId });
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  leave: async (vehicleId: string) => {
    const { data } = await api.post('/queue/leave', { vehicleId });
    return unwrap(data as ApiResponse<unknown>);
  },
  myOffers: async () => {
    const { data } = await api.get('/queue/offers/mine');
    return unwrap(data as ApiResponse<Record<string, unknown>[]>);
  },
  acceptOffer: async (offerId: string) => {
    const { data } = await api.post(`/queue/offers/${offerId}/accept`);
    return unwrap(data as ApiResponse<unknown>);
  },
  declineOffer: async (offerId: string) => {
    const { data } = await api.post(`/queue/offers/${offerId}/decline`);
    return unwrap(data as ApiResponse<unknown>);
  },
  skipOffer: async (offerId: string) => {
    const { data } = await api.post(`/queue/offers/${offerId}/skip`);
    return unwrap(data as ApiResponse<unknown>);
  },
  board: async (transportRequestId: string) => {
    const { data } = await api.get(`/queue/board/${transportRequestId}`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  assignCompanyVehicle: async (slotId: string, vehicleId: string) => {
    const { data } = await api.post('/queue/assign-company-vehicle', {
      slotId,
      vehicleId,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  preliminaryConfirm: async (queueEntryId: string) => {
    const { data } = await api.post('/queue/preliminary-confirm', {
      queueEntryId,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  cancelPreliminary: async (queueEntryId: string) => {
    const { data } = await api.post(
      `/queue/cancel-preliminary/${queueEntryId}`,
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  finalConfirm: async (slotId: string, notes?: string) => {
    const { data } = await api.post('/queue/final-confirm', { slotId, notes });
    return unwrap(data as ApiResponse<unknown>);
  },
  readyForLoading: async (slotId: string) => {
    const { data } = await api.post('/queue/ready-for-loading', { slotId });
    return unwrap(data as ApiResponse<unknown>);
  },
  documents: async (transportRequestId: string) => {
    const { data } = await api.get(`/queue/documents/${transportRequestId}`);
    return unwrap(data as ApiResponse<unknown[]>);
  },
  operationsBoard: async (params?: QueueOperationsBoardParams) => {
    const { data } = await api.get('/queue/operations/board', { params });
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsDashboard: async () => {
    const { data } = await api.get('/queue/operations/dashboard');
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsStatistics: async (params?: { from?: string; to?: string }) => {
    const { data } = await api.get('/queue/operations/statistics', { params });
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsMonitoring: async () => {
    const { data } = await api.get('/queue/operations/monitoring');
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsArchive: async (params?: QueueArchiveParams) => {
    const { data } = await api.get('/queue/operations/archive', { params });
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsArchiveCsvUrl: (params?: QueueArchiveParams) => {
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v != null && v !== '') qs.set(k, String(v));
      }
    }
    const q = qs.toString();
    return `/api/v1/queue/operations/archive/export.csv${q ? `?${q}` : ''}`;
  },
  entryTimeline: async (id: string) => {
    const { data } = await api.get(`/queue/entries/${id}/timeline`);
    return unwrap(data as ApiResponse<unknown[]>);
  },
  slotTimeline: async (id: string) => {
    const { data } = await api.get(`/queue/slots/${id}/timeline`);
    return unwrap(data as ApiResponse<unknown[]>);
  },
  operationsRowDetail: async (rowKey: string) => {
    const { data } = await api.get(
      `/queue/operations/rows/${encodeURIComponent(rowKey)}`,
    );
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  operationsRowAudit: async (rowKey: string) => {
    const { data } = await api.get(
      `/queue/operations/rows/${encodeURIComponent(rowKey)}/audit`,
    );
    return unwrap(data as ApiResponse<unknown[]>);
  },
  callNext: async (transportRequestId: string, slotId?: string) => {
    const { data } = await api.post('/queue/operations/call-next', {
      transportRequestId,
      slotId,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  cancelEntry: async (id: string) => {
    const { data } = await api.post(`/queue/operations/entries/${id}/cancel`);
    return unwrap(data as ApiResponse<unknown>);
  },
  forceMove: async (body: {
    vehicleId: string;
    newPositionAt?: string;
    behindVehicleId?: string;
  }) => {
    const { data } = await api.post('/queue/operations/force-move', body);
    return unwrap(data as ApiResponse<unknown>);
  },
  adjustPosition: async (vehicleId: string, positionAt: string) => {
    const { data } = await api.patch('/queue/operations/position', {
      vehicleId,
      positionAt,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  suspendRequest: async (id: string, notes?: string) => {
    const { data } = await api.post(`/queue/operations/requests/${id}/suspend`, {
      notes,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  resumeRequest: async (id: string, notes?: string) => {
    const { data } = await api.post(`/queue/operations/requests/${id}/resume`, {
      notes,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  reopenEntry: async (id: string) => {
    const { data } = await api.post(`/queue/operations/entries/${id}/reopen`);
    return unwrap(data as ApiResponse<unknown>);
  },
  override: async (body: {
    slotId: string;
    vehicleId: string;
    driverUserId?: string;
    reason: string;
  }) => {
    const { data } = await api.post('/queue/override', body);
    return unwrap(data as ApiResponse<unknown>);
  },
};

export const objectionsApi = {
  list: async () => {
    const { data } = await api.get('/objections');
    return unwrap(data as ApiResponse<unknown[]>);
  },
  create: async (body: Record<string, unknown>) => {
    const { data } = await api.post('/objections', body);
    return unwrap(data as ApiResponse<unknown>);
  },
  resolve: async (
    id: string,
    status: 'RESOLVED' | 'REJECTED',
    resolutionNote: string,
  ) => {
    const { data } = await api.post(`/objections/${id}/resolve`, {
      status,
      resolutionNote,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
};

export const filesApi = {
  upload: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const { data } = await api.post('/files/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap(data as ApiResponse<{ id: string; originalName: string }>);
  },
};

export const allocationApi = {
  dashboard: async () => {
    const { data } = await api.get('/allocation/dashboard');
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  workspace: async (requestId: string) => {
    const { data } = await api.get(`/transport-requests/${requestId}/allocation`);
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  recommendations: async (requestId: string) => {
    const { data } = await api.get(
      `/transport-requests/${requestId}/allocation/recommendations`,
    );
    return unwrap(data as ApiResponse<Record<string, unknown>>);
  },
  history: async (requestId: string) => {
    const { data } = await api.get(
      `/transport-requests/${requestId}/allocation/history`,
    );
    return unwrap(data as ApiResponse<unknown[]>);
  },
  updateLine: async (
    allocationId: string,
    body: Record<string, unknown>,
  ) => {
    const { data } = await api.patch(
      `/vehicle-allocations/${allocationId}`,
      body,
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  confirmLine: async (allocationId: string) => {
    const { data } = await api.post(
      `/vehicle-allocations/${allocationId}/confirm`,
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  cancelLine: async (allocationId: string, reason?: string) => {
    const { data } = await api.delete(`/vehicle-allocations/${allocationId}`, {
      data: { reason },
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  confirmPlan: async (requestId: string) => {
    const { data } = await api.post(
      `/transport-requests/${requestId}/allocation/confirm`,
    );
    return unwrap(data as ApiResponse<unknown>);
  },
  cancelPlan: async (requestId: string, reason?: string) => {
    const { data } = await api.post(
      `/transport-requests/${requestId}/allocation/cancel`,
      { reason },
    );
    return unwrap(data as ApiResponse<unknown>);
  },
};

export const permitsApi = {
  list: async (params?: Record<string, string | number>) => {
    const { data } = await api.get('/permits', { params });
    return unwrap(data as ApiResponse<unknown>);
  },
  stats: async () => {
    const { data } = await api.get('/permits/stats');
    return unwrap(data as ApiResponse<unknown>);
  },
  get: async (id: string) => {
    const { data } = await api.get(`/permits/${id}`);
    return unwrap(data as ApiResponse<unknown>);
  },
  validation: async (id: string) => {
    const { data } = await api.get(`/permits/${id}/validation`);
    return unwrap(data as ApiResponse<unknown>);
  },
  evaluate: async (id: string) => {
    const { data } = await api.post(`/permits/${id}/evaluate`);
    return unwrap(data as ApiResponse<unknown>);
  },
  revoke: async (id: string, reason: string) => {
    const { data } = await api.post(`/permits/${id}/revoke`, { reason });
    return unwrap(data as ApiResponse<unknown>);
  },
  qr: async (id: string) => {
    const { data } = await api.get(`/permits/${id}/qr`);
    return unwrap(data as ApiResponse<unknown>);
  },
  verify: async (permitNumber: string) => {
    const { data } = await api.get(`/permits/verify/${permitNumber}`);
    return unwrap(data as ApiResponse<unknown>);
  },
  printHtml: async (id: string) => {
    const { data } = await api.get<string>(`/permits/${id}/print`, {
      responseType: 'text',
      transformResponse: [(body) => body],
      headers: { Accept: 'text/html' },
    });
    return data;
  },
};

export type ReportKind =
  | 'executive'
  | 'cases'
  | 'queue'
  | 'fleet'
  | 'permits'
  | 'documents'
  | 'companies'
  | 'drivers'
  | 'exceptions'
  | 'timeline';

export type ReportParams = Record<string, string | number | undefined>;

export type ReportMeta = {
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

export type ReportPaginated<T> = {
  items: T[];
  meta: ReportMeta;
};

function reportsQueryString(params?: ReportParams): string {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v != null && v !== '') qs.set(k, String(v));
    }
  }
  return qs.toString();
}

function reportGet<T>(path: string, params?: ReportParams) {
  return async () => {
    const { data } = await api.get(path, { params });
    return unwrap(data as ApiResponse<T>);
  };
}

export const reportsApi = {
  catalog: async () => {
    const { data } = await api.get('/reports/catalog');
    return unwrap(data as ApiResponse<{ kinds: ReportKind[] }>);
  },
  executive: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>('/reports/executive', params)(),
  cases: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/cases',
      params,
    )(),
  casesSummary: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>('/reports/cases/summary', params)(),
  queue: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/queue',
      params,
    )(),
  queueSummary: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>('/reports/queue/summary', params)(),
  fleet: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/fleet',
      params,
    )(),
  fleetSummary: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>('/reports/fleet/summary', params)(),
  permits: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/permits',
      params,
    )(),
  permitsSummary: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>('/reports/permits/summary', params)(),
  documents: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/documents',
      params,
    )(),
  documentsSummary: (params?: ReportParams) =>
    reportGet<Record<string, unknown>>(
      '/reports/documents/summary',
      params,
    )(),
  companies: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/companies',
      params,
    )(),
  drivers: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/drivers',
      params,
    )(),
  exceptions: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/exceptions',
      params,
    )(),
  timeline: (params?: ReportParams) =>
    reportGet<ReportPaginated<Record<string, unknown>>>(
      '/reports/timeline',
      params,
    )(),
  exportCsvUrl: (kind: ReportKind, params?: ReportParams) => {
    const qs = reportsQueryString(params);
    return `/api/v1/reports/${kind}/export.csv${qs ? `?${qs}` : ''}`;
  },
  exportHtmlUrl: (kind: ReportKind, params?: ReportParams) => {
    const qs = reportsQueryString(params);
    return `/api/v1/reports/${kind}/export.html${qs ? `?${qs}` : ''}`;
  },
};

export const documentsApi = {
  list: async (params?: Record<string, string | number>) => {
    const { data } = await api.get('/transport-documents', { params });
    return unwrap(data as ApiResponse<unknown>);
  },
  stats: async () => {
    const { data } = await api.get('/transport-documents/stats');
    return unwrap(data as ApiResponse<unknown>);
  },
  get: async (id: string) => {
    const { data } = await api.get(`/transport-documents/${id}`);
    return unwrap(data as ApiResponse<unknown>);
  },
  promote: async (id: string) => {
    const { data } = await api.post(`/transport-documents/${id}/promote`);
    return unwrap(data as ApiResponse<unknown>);
  },
  print: async (id: string, printerLabel?: string) => {
    const { data } = await api.post(`/transport-documents/${id}/print`, {
      printerLabel,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  reprint: async (
    id: string,
    body: { printType: string; reason: string; printerLabel?: string },
  ) => {
    const { data } = await api.post(`/transport-documents/${id}/reprint`, body);
    return unwrap(data as ApiResponse<unknown>);
  },
  issue: async (id: string) => {
    const { data } = await api.post(`/transport-documents/${id}/issue`);
    return unwrap(data as ApiResponse<unknown>);
  },
  cancel: async (id: string, reason: string) => {
    const { data } = await api.post(`/transport-documents/${id}/cancel`, {
      reason,
    });
    return unwrap(data as ApiResponse<unknown>);
  },
  qr: async (id: string) => {
    const { data } = await api.get(`/transport-documents/${id}/qr`);
    return unwrap(data as ApiResponse<unknown>);
  },
  printHtml: async (id: string) => {
    const { data } = await api.get<string>(
      `/transport-documents/${id}/print-html`,
      {
        responseType: 'text',
        transformResponse: [(body) => body],
        headers: { Accept: 'text/html' },
      },
    );
    return data;
  },
  pdf: async (id: string) => {
    const { data } = await api.get(`/transport-documents/${id}/pdf`, {
      responseType: 'blob',
    });
    return data as Blob;
  },
};

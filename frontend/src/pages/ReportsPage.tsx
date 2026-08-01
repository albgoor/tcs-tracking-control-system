import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  FileBadge2,
  FileText,
  ListOrdered,
  ShieldAlert,
  Truck,
  UsersRound,
} from 'lucide-react';
import { reportsApi } from '@/services/endpoints';
import type { ReportKind, ReportPaginated, ReportParams } from '@/services/endpoints';
import {
  Button,
  Card,
  ErrorState,
  Field,
  IconAvatar,
  Input,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';
import {
  ExportMenu,
  ReportChartCard,
  ReportEmptyState,
  ReportFilterBar,
  ReportKpiGrid,
  ReportTable,
  reportCell,
  resolvePath,
  useReportSearchParams,
} from '@/components/reports';
import type { ReportColumn, ReportFilterValue } from '@/components/reports';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate } from '@/utils/format';

type Row = Record<string, unknown>;

const TAB_ORDER: ReportKind[] = [
  'executive',
  'cases',
  'queue',
  'fleet',
  'permits',
  'documents',
  'companies',
  'drivers',
  'exceptions',
  'timeline',
];

const TAB_ICON: Record<ReportKind, typeof BarChart3> = {
  executive: BarChart3,
  cases: ClipboardList,
  queue: ListOrdered,
  fleet: Truck,
  permits: FileBadge2,
  documents: FileText,
  companies: Building2,
  drivers: UsersRound,
  exceptions: ShieldAlert,
  timeline: Activity,
};

const CASE_STATUSES = [
  'DRAFT', 'PENDING', 'UNDER_REVIEW', 'RETURNED_FOR_REVISION', 'APPROVED',
  'REJECTED', 'ASSIGNED', 'LOADING', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED',
  'CANCELLED',
];
const PERMIT_STATUSES = [
  'DRAFT', 'GENERATED', 'ISSUED', 'ACTIVATED', 'USED', 'EXPIRED', 'REVOKED', 'CANCELLED',
];
const DOCUMENT_STATUSES = [
  'PREPARED', 'GENERATED', 'PRINTED', 'ISSUED', 'IN_USE', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'VOID',
];
const VEHICLE_TYPES = ['TRACTOR_HEAD', 'TRUCK', 'FLATBED', 'TANKER', 'DUMP_TRUCK', 'REFRIGERATED'];

const LIST_FN: Partial<
  Record<ReportKind, (params: ReportParams) => Promise<ReportPaginated<Row>>>
> = {
  cases: reportsApi.cases,
  queue: reportsApi.queue,
  fleet: reportsApi.fleet,
  permits: reportsApi.permits,
  documents: reportsApi.documents,
  companies: reportsApi.companies,
  drivers: reportsApi.drivers,
  exceptions: reportsApi.exceptions,
};

const SUMMARY_FN: Partial<Record<ReportKind, (params: ReportParams) => Promise<Row>>> = {
  cases: reportsApi.casesSummary,
  queue: reportsApi.queueSummary,
  fleet: reportsApi.fleetSummary,
  permits: reportsApi.permitsSummary,
  documents: reportsApi.documentsSummary,
};

/** Flattens one level of nested numeric/string metrics for the generic KPI grid (e.g. queue.summary's live/wait/outcomes buckets). */
function flattenSummary(summary: Row): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'range' || key === 'note') continue;
    if (typeof value === 'number' || typeof value === 'string') {
      out[key] = value;
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [subKey, subValue] of Object.entries(value as Row)) {
        if (subKey === 'note') continue;
        if (typeof subValue === 'number' || typeof subValue === 'string') {
          out[`${key}.${subKey}`] = subValue;
        }
      }
    }
  }
  return out;
}

export function ReportsPage() {
  const { t, i18n } = useTranslation();
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const sp = useReportSearchParams('executive');

  const canPermitsDetail = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR');
  const canDocumentsDetail = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const isOpsRole = hasRole('ADMIN', 'SUPERVISOR', 'CONTROLLER', 'LOGISTICS_OPERATOR');

  const catalogQuery = useQuery({
    queryKey: ['reports-catalog'],
    queryFn: () => reportsApi.catalog(),
  });

  const availableKinds = useMemo(
    () => TAB_ORDER.filter((kind) => catalogQuery.data?.kinds?.includes(kind)),
    [catalogQuery.data],
  );

  const activeTab: ReportKind =
    (availableKinds.includes(sp.tab as ReportKind) ? (sp.tab as ReportKind) : availableKinds[0]) ??
    'executive';

  useEffect(() => {
    if (!catalogQuery.data || !availableKinds.length) return;
    if (!availableKinds.includes(sp.tab as ReportKind)) {
      sp.setTab(availableKinds[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogQuery.data, availableKinds, sp.tab]);

  const isExecutive = activeTab === 'executive';
  const isTimeline = activeTab === 'timeline';
  const listFn = LIST_FN[activeTab];
  const summaryFn = SUMMARY_FN[activeTab];

  const params = sp.toParams();

  const hasAccess = availableKinds.length > 0;

  const executiveQuery = useQuery({
    queryKey: ['reports-executive', params],
    queryFn: () => reportsApi.executive(params),
    enabled: isExecutive && hasAccess,
  });

  const summaryQuery = useQuery({
    queryKey: ['reports-summary', activeTab, params],
    queryFn: () => summaryFn!(params),
    enabled: Boolean(summaryFn) && hasAccess,
  });

  const listQuery = useQuery({
    queryKey: ['reports-list', activeTab, params],
    queryFn: () => listFn!(params),
    enabled: Boolean(listFn) && hasAccess,
  });

  const isFetching = isExecutive
    ? executiveQuery.isFetching
    : summaryQuery.isFetching || listQuery.isFetching;
  const lastUpdatedAt = isExecutive
    ? executiveQuery.dataUpdatedAt
    : Math.max(summaryQuery.dataUpdatedAt || 0, listQuery.dataUpdatedAt || 0);
  const lastUpdated = lastUpdatedAt
    ? new Intl.DateTimeFormat(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(lastUpdatedAt)
    : t('reports.neverUpdated');

  const refresh = () => {
    if (isExecutive) void executiveQuery.refetch();
    if (summaryFn) void summaryQuery.refetch();
    if (listFn) void listQuery.refetch();
  };

  const handleApply = (next: ReportFilterValue) => {
    sp.applyFilters({
      preset: next.preset,
      from: next.preset === 'custom' ? next.from : undefined,
      to: next.preset === 'custom' ? next.to : undefined,
      status: next.status,
      q: next.q,
    });
  };

  const filterValue: ReportFilterValue = {
    preset: sp.preset,
    from: sp.from,
    to: sp.to,
    status: sp.status,
    q: sp.q,
  };

  const statusOptionsByTab: Record<string, string[]> = {
    cases: CASE_STATUSES,
    permits: PERMIT_STATUSES,
    documents: DOCUMENT_STATUSES,
  };
  const statusOptions = (statusOptionsByTab[activeTab] ?? []).map((value) => ({
    value,
    label: enumLabel(t, 'statuses', value),
  }));
  const showStatus = Boolean(statusOptionsByTab[activeTab]);
  const showSearch = ['cases', 'fleet', 'permits', 'documents', 'companies'].includes(activeTab);

  const extraFilters = (
    <>
      {activeTab === 'queue' ? (
        <Field label={t('reports.filters.queueMode')}>
          <Select value={sp.queueMode} onChange={(e) => sp.setQueueMode(e.target.value)}>
            <option value="live">{t('reports.queueModes.live')}</option>
            <option value="archive">{t('reports.queueModes.archive')}</option>
          </Select>
        </Field>
      ) : null}
      {activeTab === 'fleet' || activeTab === 'cases' ? (
        <Field label={t('reports.filters.vehicleType')}>
          <Select value={sp.vehicleType} onChange={(e) => sp.setVehicleType(e.target.value)}>
            <option value="">{t('common.all')}</option>
            {VEHICLE_TYPES.map((vt) => (
              <option key={vt} value={vt}>
                {enumLabel(t, 'vehicleTypes', vt)}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {isOpsRole && !isTimeline ? (
        <Field label={t('reports.filters.companyId')}>
          <Input
            value={sp.companyId}
            onChange={(e) => sp.setCompanyId(e.target.value)}
            placeholder="uuid"
          />
        </Field>
      ) : null}
    </>
  );

  const columns = useMemo(() => buildColumns(activeTab, t), [activeTab, t]);

  const handleRowClick = (row: Row) => {
    if (activeTab === 'cases') {
      navigate(`/transport-requests/${row.id}`);
    } else if (activeTab === 'queue' || activeTab === 'exceptions') {
      const caseId = resolvePath(row, 'transportRequest.id') ?? resolvePath(row, 'transportRequestId');
      if (caseId) navigate(`/transport-requests/${caseId}`);
    } else if (activeTab === 'fleet') {
      navigate(`/vehicles/${row.id}`);
    } else if (activeTab === 'permits' && canPermitsDetail) {
      navigate(`/permits/${row.id}`);
    } else if (activeTab === 'documents' && canDocumentsDetail) {
      navigate(`/documents/${row.id}`);
    }
  };

  const isRowClickable =
    activeTab === 'cases' ||
    activeTab === 'queue' ||
    activeTab === 'exceptions' ||
    activeTab === 'fleet' ||
    (activeTab === 'permits' && canPermitsDetail) ||
    (activeTab === 'documents' && canDocumentsDetail);

  if (catalogQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (catalogQuery.isError) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => catalogQuery.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }

  if (!availableKinds.length) {
    return <ReportEmptyState message={t('reports.accessDenied')} />;
  }

  return (
    <div>
      <PageHeader
        title={t('reports.title')}
        description={t('reports.operationalSubtitle')}
        actions={
          !isTimeline ? (
            <ExportMenu
              csvUrl={reportsApi.exportCsvUrl(activeTab, params)}
              htmlUrl={reportsApi.exportHtmlUrl(activeTab, params)}
              filename={`${activeTab}-report.csv`}
            />
          ) : undefined
        }
      />

      <div className="mb-5 flex items-center justify-between gap-3 text-xs font-medium text-(--text-muted)">
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-(--success)" aria-hidden="true" />
          <span className="font-bold">{t('reports.lastUpdated')}:</span>
          <time>{lastUpdated}</time>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5 overflow-x-auto rounded-2xl border border-(--border-soft) bg-(--surface) p-1.5 shadow-(--shadow-xs)">
        {availableKinds.map((kind) => {
          const Icon = TAB_ICON[kind];
          const isActive = kind === activeTab;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => sp.setTab(kind)}
              className={
                isActive
                  ? 'inline-flex min-h-9 items-center gap-2 rounded-xl bg-(--accent) px-3.5 text-[13px] font-bold text-white shadow-lg shadow-orange-500/15'
                  : 'inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold text-(--text-muted) transition hover:bg-(--surface-muted) hover:text-(--text)'
              }
            >
              <Icon size={15} aria-hidden="true" />
              {t(`reports.tabs.${kind}`)}
            </button>
          );
        })}
      </div>

      {isTimeline ? (
        <TimelineTabLink />
      ) : (
        <>
          <ReportFilterBar
            value={filterValue}
            onApply={handleApply}
            onReset={sp.reset}
            onRefresh={refresh}
            refreshing={isFetching}
            showStatus={showStatus}
            showSearch={showSearch}
            statusOptions={statusOptions}
            extra={extraFilters}
          />

          {isExecutive ? (
            <ExecutiveTab query={executiveQuery} t={t} />
          ) : (
            <TableTab
              summaryQuery={summaryFn ? summaryQuery : undefined}
              listQuery={listQuery}
              columns={columns}
              page={sp.page}
              onPageChange={sp.setPage}
              onRowClick={isRowClickable ? handleRowClick : undefined}
              emptyMessage={t('reports.empty')}
              t={t}
            />
          )}
        </>
      )}
    </div>
  );
}

function TimelineTabLink() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Card className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <IconAvatar tone="accent" size="lg">
          <Activity size={20} />
        </IconAvatar>
        <div>
          <div className="text-base font-extrabold">{t('reports.timeline.title')}</div>
          <div className="mt-1 text-sm text-(--text-muted)">{t('reports.timeline.description')}</div>
        </div>
      </div>
      <Button onClick={() => navigate('/operations-timeline')}>
        {t('reports.tabs.timeline')}
      </Button>
    </Card>
  );
}

function ExecutiveTab({
  query,
  t,
}: {
  query: UseQueryResult<Row>;
  t: TFunction;
}) {
  if (query.isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => query.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }

  const data = query.data;
  const kpis = (data.kpis as Row) ?? {};
  const charts = (data.charts as Row) ?? {};

  const dailyCases = (charts.dailyCasesCreated as Array<Row>) ?? [];
  const dailyPermits = (charts.dailyPermitsIssued as Array<Row>) ?? [];
  const dailyDocuments = (charts.dailyDocumentsGenerated as Array<Row>) ?? [];
  const casesByStatus = ((charts.casesByStatus as Array<Row>) ?? []).map((row) => ({
    ...row,
    statusLabel: enumLabel(t, 'statuses', String(row.status ?? '')),
  }));
  const queueByType = ((charts.queueDepthByVehicleType as Array<Row>) ?? []).map((row) => ({
    ...row,
    vehicleTypeLabel: enumLabel(t, 'vehicleTypes', String(row.vehicleType ?? '')),
  }));
  const topCompanies = (charts.topCompanies as Array<Row>) ?? [];

  return (
    <div>
      <ReportKpiGrid data={kpis} />

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <ReportChartCard
          title={t('reports.charts.dailyCasesCreated')}
          data={dailyCases}
          dataKey="count"
          nameKey="date"
          type="line"
          emptyMessage={t('reports.empty')}
        />
        <ReportChartCard
          title={t('reports.charts.dailyPermitsIssued')}
          data={dailyPermits}
          dataKey="count"
          nameKey="date"
          type="line"
          color="var(--info)"
          emptyMessage={t('reports.empty')}
        />
        <ReportChartCard
          title={t('reports.charts.dailyDocumentsGenerated')}
          data={dailyDocuments}
          dataKey="count"
          nameKey="date"
          type="line"
          color="var(--success)"
          emptyMessage={t('reports.empty')}
        />
        <ReportChartCard
          title={t('reports.charts.casesByStatus')}
          data={casesByStatus}
          dataKey="count"
          nameKey="statusLabel"
          type="bar"
          emptyMessage={t('reports.empty')}
        />
        <ReportChartCard
          title={t('reports.charts.queueDepthByVehicleType')}
          data={queueByType}
          dataKey="count"
          nameKey="vehicleTypeLabel"
          type="bar"
          color="var(--warning)"
          emptyMessage={t('reports.empty')}
        />
        <ReportChartCard
          title={t('reports.charts.topCompanies')}
          data={topCompanies}
          dataKey="count"
          nameKey="name"
          type="bar"
          color="var(--danger)"
          emptyMessage={t('reports.empty')}
        />
      </div>
    </div>
  );
}

function TableTab({
  summaryQuery,
  listQuery,
  columns,
  page,
  onPageChange,
  onRowClick,
  emptyMessage,
  t,
}: {
  summaryQuery?: UseQueryResult<Row>;
  listQuery: UseQueryResult<ReportPaginated<Row>>;
  columns: ReportColumn<Row>[];
  page: number;
  onPageChange: (page: number) => void;
  onRowClick?: (row: Row) => void;
  emptyMessage: string;
  t: TFunction;
}) {
  return (
    <div>
      {summaryQuery ? (
        summaryQuery.isLoading ? (
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : summaryQuery.isError || !summaryQuery.data ? (
          <ErrorState
            message={t('common.loadError')}
            onRetry={() => summaryQuery.refetch()}
            retryLabel={t('common.retry')}
          />
        ) : (
          <div className="mb-5">
            <ReportKpiGrid data={flattenSummary(summaryQuery.data)} />
          </div>
        )
      ) : null}

      {listQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : listQuery.isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => listQuery.refetch()}
          retryLabel={t('common.retry')}
        />
      ) : (
        <ReportTable
          columns={columns}
          rows={listQuery.data?.items ?? []}
          rowKey={(row) => String(row.id)}
          meta={listQuery.data?.meta}
          page={page}
          onPageChange={onPageChange}
          onRowClick={onRowClick}
          emptyMessage={emptyMessage}
        />
      )}
    </div>
  );
}

function buildColumns(kind: ReportKind, t: TFunction): ReportColumn<Row>[] {
  switch (kind) {
    case 'cases':
      return [
        { key: 'caseNumber', header: t('requests.caseNumber') },
        { key: 'requestNumber', header: t('requests.requestNumber') },
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
        { key: 'company.name', header: t('common.company') },
        {
          key: 'vehicleType',
          header: t('common.type'),
          render: (row) =>
            row.vehicleType ? enumLabel(t, 'vehicleTypes', String(row.vehicleType)) : '—',
        },
        {
          key: 'createdAt',
          header: t('requests.createdAt'),
          render: (row) => (row.createdAt ? formatDate(String(row.createdAt)) : '—'),
        },
      ];
    case 'queue':
      return [
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
        { key: 'vehicle.plateNumber', header: t('vehicles.plate') },
        { key: 'driverUser.fullName', header: t('queue.driver') },
        { key: 'transportRequest.caseNumber', header: t('requests.caseNumber') },
        { key: 'transportRequest.requestNumber', header: t('requests.requestNumber') },
        {
          key: 'createdAt',
          header: t('requests.createdAt'),
          render: (row) => (row.createdAt ? formatDate(String(row.createdAt)) : '—'),
        },
      ];
    case 'fleet':
      return [
        { key: 'plateNumber', header: t('vehicles.plate') },
        {
          key: 'vehicleType',
          header: t('common.type'),
          render: (row) =>
            row.vehicleType ? enumLabel(t, 'vehicleTypes', String(row.vehicleType)) : '—',
        },
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
        { key: 'company.name', header: t('common.company') },
        { key: 'ownerUser.fullName', header: t('common.owner') },
        { key: 'counts.allocations', header: t('reports.columns.allocations') },
        { key: 'counts.queueEntries', header: t('reports.columns.queueEntries') },
        { key: 'counts.permits', header: t('reports.columns.permits') },
      ];
    case 'permits':
      return [
        { key: 'permitNumber', header: t('permits.permitNumber') },
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
        { key: 'transportRequest.caseNumber', header: t('requests.caseNumber') },
        { key: 'transportRequest.company.name', header: t('common.company') },
        {
          key: 'issuedAt',
          header: t('permits.issueDate'),
          render: (row) => (row.issuedAt ? formatDate(String(row.issuedAt)) : '—'),
        },
        {
          key: 'expiryDate',
          header: t('reports.columns.expiry'),
          render: (row) => (row.expiryDate ? formatDate(String(row.expiryDate)) : '—'),
        },
      ];
    case 'documents':
      return [
        { key: 'documentNumber', header: t('documents.documentNumber') },
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
        { key: 'transportRequest.caseNumber', header: t('requests.caseNumber') },
        { key: 'vehicle.plateNumber', header: t('vehicles.plate') },
        { key: 'company.name', header: t('common.company') },
        {
          key: 'createdAt',
          header: t('requests.createdAt'),
          render: (row) => (row.createdAt ? formatDate(String(row.createdAt)) : '—'),
        },
      ];
    case 'companies':
      return [
        { key: 'name', header: t('common.name') },
        { key: 'metrics.totalVehicles', header: t('reports.columns.totalVehicles') },
        { key: 'metrics.totalUsers', header: t('reports.columns.totalUsers') },
        { key: 'metrics.totalCases', header: t('reports.columns.totalCases') },
        { key: 'metrics.casesInRange', header: t('reports.columns.casesInRange') },
        { key: 'metrics.permitsIssued', header: t('reports.columns.permitsIssued') },
        { key: 'metrics.documentsIssued', header: t('reports.columns.documentsIssued') },
      ];
    case 'drivers':
      return [
        { key: 'fullName', header: t('common.name') },
        { key: 'email', header: t('common.email') },
        { key: 'phone', header: t('common.phone') },
        { key: 'company.name', header: t('common.company') },
        {
          key: 'driverStatus',
          header: t('common.status'),
          render: (row) => (row.driverStatus ? <StatusBadge status={String(row.driverStatus)} /> : '—'),
        },
        { key: 'metrics.slots', header: t('reports.columns.slots') },
        { key: 'metrics.queueEntries', header: t('reports.columns.queueEntries') },
        { key: 'metrics.documents', header: t('reports.columns.documents') },
      ];
    case 'exceptions':
      return [
        {
          key: 'type',
          header: t('common.type'),
          render: (row) => (row.type ? String(row.type).replace(/_/g, ' ') : '—'),
        },
        {
          key: 'date',
          header: t('reports.columns.date'),
          render: (row) => (row.date ? formatDate(String(row.date)) : '—'),
        },
        { key: 'caseNumber', header: t('requests.caseNumber') },
        { key: 'reference', header: t('reports.columns.reference') },
        { key: 'reason', header: t('reports.columns.reason') },
        {
          key: 'status',
          header: t('common.status'),
          render: (row) => <StatusBadge status={String(row.status ?? '')} />,
        },
      ];
    default:
      return [{ key: 'id', header: t('common.details'), render: (row) => reportCell(row, 'id') }];
  }
}

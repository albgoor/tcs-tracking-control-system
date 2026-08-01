import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { reportsApi } from '@/services/endpoints';
import { ErrorState, Field, Input, PageHeader, Skeleton } from '@/components/ui';
import {
  ReportFilterBar,
  ReportTable,
  resolvePath,
  useReportSearchParams,
} from '@/components/reports';
import type { ReportColumn, ReportFilterValue } from '@/components/reports';
import { enumLabel } from '@/utils/enum-labels';
import { useAuth } from '@/contexts/useAuth';
import { formatDate } from '@/utils/format';

type Row = Record<string, unknown>;

export function OperationsTimelinePage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const sp = useReportSearchParams('timeline');
  const isOpsRole = hasRole('ADMIN', 'SUPERVISOR', 'CONTROLLER', 'LOGISTICS_OPERATOR');

  const params = sp.toParams();

  const timelineQuery = useQuery({
    queryKey: ['operations-timeline', params],
    queryFn: () => reportsApi.timeline(params),
  });

  const filterValue: ReportFilterValue = {
    preset: sp.preset,
    from: sp.from,
    to: sp.to,
    status: sp.status,
    q: sp.q,
  };

  const handleApply = (next: ReportFilterValue) => {
    sp.applyFilters({
      preset: next.preset,
      from: next.preset === 'custom' ? next.from : undefined,
      to: next.preset === 'custom' ? next.to : undefined,
      q: next.q,
    });
  };

  const columns: ReportColumn<Row>[] = useMemo(
    () => [
      {
        key: 'time',
        header: t('reports.columns.date'),
        render: (row) => (
          <span dir="ltr">{row.time ? formatDate(String(row.time)) : '—'}</span>
        ),
      },
      {
        key: 'title',
        header: t('reports.timeline.event'),
        render: (row) => (
          <div>
            <div className="font-semibold">{String(row.title ?? '—')}</div>
            {row.eventType ? (
              <div className="mt-0.5 text-xs text-(--text-muted)">
                {String(row.eventType).replace(/_/g, ' ')}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: 'transportRequestId',
        header: t('reports.timeline.reference'),
        render: (row) =>
          row.transportRequestId ? (
            <button
              type="button"
              className="font-semibold text-(--accent) hover:underline"
              onClick={() => navigate(`/transport-requests/${row.transportRequestId}`)}
            >
              {t('reports.timeline.viewCase')}
            </button>
          ) : (
            '—'
          ),
      },
      {
        key: 'actor',
        header: t('reports.timeline.actor'),
        render: (row) => {
          const name = resolvePath(row, 'actor.fullName');
          const role = resolvePath(row, 'actor.role');
          if (!name) return '—';
          return (
            <div>
              <div className="font-semibold">{String(name)}</div>
              {role ? (
                <div className="mt-0.5 text-xs text-(--text-muted)">
                  {enumLabel(t, 'roles', String(role))}
                </div>
              ) : null}
            </div>
          );
        },
      },
    ],
    [t, navigate],
  );

  return (
    <div>
      <PageHeader
        title={t('reports.timeline.title')}
        description={t('reports.timeline.description')}
      />

      <ReportFilterBar
        value={filterValue}
        onApply={handleApply}
        onReset={sp.reset}
        onRefresh={() => void timelineQuery.refetch()}
        refreshing={timelineQuery.isFetching}
        showStatus={false}
        showSearch
        extra={
          isOpsRole ? (
            <Field label={t('reports.filters.companyId')}>
              <Input
                value={sp.companyId}
                onChange={(e) => sp.setCompanyId(e.target.value)}
                placeholder="uuid"
              />
            </Field>
          ) : undefined
        }
      />

      {timelineQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : timelineQuery.isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => timelineQuery.refetch()}
          retryLabel={t('common.retry')}
        />
      ) : (
        <ReportTable
          columns={columns}
          rows={timelineQuery.data?.items ?? []}
          rowKey={(row) =>
            `${String(row.transportRequestId ?? 'row')}-${String(row.time)}-${String(row.title)}`
          }
          meta={timelineQuery.data?.meta}
          page={sp.page}
          onPageChange={sp.setPage}
          emptyMessage={t('reports.timeline.empty')}
        />
      )}
    </div>
  );
}

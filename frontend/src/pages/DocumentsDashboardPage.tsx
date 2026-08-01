import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FileText, Printer, ShieldCheck, Ban } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { documentsApi } from '@/services/endpoints';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
} from '@/components/ui';
import { useOverlaySearchParams } from '@/components/overlays';
import { DocumentPreviewDialog } from '@/components/documents/DocumentPreviewDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { formatDate, formatNumber } from '@/utils/format';
import { enumLabel } from '@/utils/enum-labels';

const DOC_STATUSES = [
  'PREPARED',
  'GENERATED',
  'PRINTED',
  'ISSUED',
  'IN_USE',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'VOID',
] as const;

type DocRow = {
  id: string;
  documentNumber: string;
  status: string;
  issuedAt: string;
  printCount: number;
  company?: { name: string } | null;
  vehicle?: { plateNumber: string } | null;
  permit?: { permitNumber: string } | null;
  transportRequest: {
    id: string;
    caseNumber: string;
  };
};

type Stats = {
  generatedToday: number;
  printedToday: number;
  issuedToday: number;
  cancelled: number;
  expired: number;
  reprintedToday: number;
  averagePerDay: number;
  recent: DocRow[];
};

export function DocumentsDashboardPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const canView = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const canMutate = hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const overlay = useOverlaySearchParams();

  const params = useMemo(
    () => ({
      page,
      limit: 20,
      ...(q.trim() ? { q: q.trim() } : {}),
      ...(status ? { status } : {}),
    }),
    [page, q, status],
  );

  const statsQuery = useQuery({
    queryKey: ['documents-stats'],
    queryFn: () => documentsApi.stats() as Promise<Stats>,
    enabled: canView,
  });

  const listQuery = useQuery({
    queryKey: ['documents', params],
    queryFn: () =>
      documentsApi.list(params) as Promise<{
        items: DocRow[];
        meta: { total: number; page: number; pages: number };
      }>,
    enabled: canView,
  });

  if (!canView) {
    return <EmptyState message={t('documents.accessDenied')} />;
  }

  const stats = statsQuery.data;
  const items = listQuery.data?.items ?? [];
  const meta = listQuery.data?.meta;

  return (
    <div>
      <PageHeader
        title={t('documents.title')}
        description={t('documents.description')}
      />

      {statsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : statsQuery.isError || !stats ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => statsQuery.refetch()}
          retryLabel={t('common.retry')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          <StatCard
            label={t('documents.kpiGeneratedToday')}
            value={formatNumber(stats.generatedToday)}
            icon={<FileText size={20} />}
            tone="info"
          />
          <StatCard
            label={t('documents.kpiPrintedToday')}
            value={formatNumber(stats.printedToday)}
            icon={<Printer size={20} />}
            tone="warning"
          />
          <StatCard
            label={t('documents.kpiIssuedToday')}
            value={formatNumber(stats.issuedToday)}
            icon={<ShieldCheck size={20} />}
            tone="success"
          />
          <StatCard
            label={t('documents.kpiCancelledExpired')}
            value={formatNumber(stats.cancelled + stats.expired)}
            icon={<Ban size={20} />}
            tone="danger"
          />
        </div>
      )}

      <Card className="mt-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-bold text-(--text-muted)">
              {t('common.search')}
            </label>
            <Input
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder={t('documents.searchPlaceholder')}
            />
          </div>
          <div className="sm:w-56">
            <label className="mb-1 block text-xs font-bold text-(--text-muted)">
              {t('common.status')}
            </label>
            <Select
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
            >
              <option value="">{t('common.all')}</option>
              {DOC_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {enumLabel(t, 'documentStatuses', s)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {listQuery.isLoading ? (
          <Skeleton className="h-48" />
        ) : listQuery.isError ? (
          <ErrorState
            message={t('common.loadError')}
            onRetry={() => listQuery.refetch()}
            retryLabel={t('common.retry')}
          />
        ) : items.length === 0 ? (
          <EmptyState message={t('common.noData')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-start text-sm">
              <thead>
                <tr className="border-b border-(--border) text-(--text-muted)">
                  <th className="px-3 py-2 font-bold">
                    {t('documents.documentNumber')}
                  </th>
                  <th className="px-3 py-2 font-bold">{t('common.status')}</th>
                  <th className="px-3 py-2 font-bold">{t('common.company')}</th>
                  <th className="px-3 py-2 font-bold">{t('queue.vehicle')}</th>
                  <th className="px-3 py-2 font-bold">{t('documents.case')}</th>
                  <th className="px-3 py-2 font-bold">{t('documents.issuedAt')}</th>
                  <th className="px-3 py-2 font-bold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-(--border)/70 hover:bg-(--surface-muted)"
                  >
                    <td className="px-3 py-3 font-semibold">
                      {row.documentNumber}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-3">{row.company?.name ?? '—'}</td>
                    <td className="px-3 py-3">
                      {row.vehicle?.plateNumber ?? '—'}
                    </td>
                    <td className="px-3 py-3">
                      <Link
                        className="font-semibold text-(--accent) hover:underline"
                        to={`/transport-requests/${row.transportRequest.id}`}
                      >
                        {row.transportRequest.caseNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-3">{formatDate(row.issuedAt)}</td>
                    <td className="px-3 py-3">
                      <Button
                        variant="secondary"
                        className="min-h-9 px-3"
                        onClick={() => overlay.openPreview(row.id)}
                      >
                        {t('common.view')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta && meta.pages > 1 ? (
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-xs text-(--text-muted)">
              {t('common.pageOf', {
                page: meta.page,
                pages: meta.pages,
                defaultValue: `Page ${meta.page} of ${meta.pages}`,
              })}
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="min-h-9 px-3"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('common.previous')}
              </Button>
              <Button
                variant="secondary"
                className="min-h-9 px-3"
                disabled={page >= meta.pages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('common.next')}
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <DocumentPreviewDialog
        open={overlay.mode === 'preview' && Boolean(overlay.id)}
        id={overlay.id ?? ''}
        onClose={overlay.close}
        canMutate={canMutate}
      />
    </div>
  );
}

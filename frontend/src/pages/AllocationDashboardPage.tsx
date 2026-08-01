import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  Layers3,
  Timer,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { allocationApi } from '@/services/endpoints';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionTitle,
  Skeleton,
  StatCard,
} from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { formatNumber } from '@/utils/format';

type Dashboard = {
  kpis: {
    waiting: number;
    partiallyAllocated: number;
    fullyAllocated: number;
    confirmed: number;
    cancelled: number;
    readyForQueue: number;
  };
  recentCases: Array<{
    id: string;
    caseNumber: string;
    requestNumber: string;
    status: string;
    allocationStatus: string;
    readyForQueue: boolean;
    weightTons: number;
    vehicleType: string;
    numberOfTrucks: number;
    company: { id: string; name: string };
  }>;
};

export function AllocationDashboardPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const canView = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'LOGISTICS_OPERATOR',
    'TRANSPORT_COMPANY',
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['allocation-dashboard'],
    queryFn: () => allocationApi.dashboard() as Promise<Dashboard>,
    enabled: canView,
  });

  if (!canView) {
    return <EmptyState message={t('allocation.accessDenied')} />;
  }

  const kpis = data?.kpis;

  return (
    <div>
      <PageHeader
        title={t('allocation.dashboard')}
        description={t('allocation.dashboardDescription')}
        actions={
          <Link to="/allocation">
            <Button>{t('allocation.openWorkspace')}</Button>
          </Link>
        }
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : isError || !kpis ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          <StatCard
            label={t('allocation.kpiWaiting')}
            value={formatNumber(kpis.waiting)}
            icon={<Timer size={20} />}
            tone="warning"
          />
          <StatCard
            label={t('allocation.kpiPartial')}
            value={formatNumber(kpis.partiallyAllocated)}
            icon={<Layers3 size={20} />}
            tone="info"
          />
          <StatCard
            label={t('allocation.kpiFully')}
            value={formatNumber(kpis.fullyAllocated)}
            icon={<ClipboardList size={20} />}
            tone="accent"
          />
          <StatCard
            label={t('allocation.kpiConfirmed')}
            value={formatNumber(kpis.confirmed)}
            icon={<CheckCircle2 size={20} />}
            tone="success"
          />
          <StatCard
            label={t('allocation.kpiReady')}
            value={formatNumber(kpis.readyForQueue)}
            icon={<CheckCircle2 size={20} />}
            tone="info"
          />
          <StatCard
            label={t('allocation.kpiCancelled')}
            value={formatNumber(kpis.cancelled)}
            icon={<ClipboardList size={20} />}
            tone="danger"
          />
        </div>
      )}

      <Card className="mt-6 p-4 sm:p-5">
        <SectionTitle title={t('allocation.recentCases')} />
        {!data?.recentCases?.length ? (
          <EmptyState message={t('allocation.noCases')} />
        ) : (
          <div className="space-y-3">
            {data.recentCases.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-soft) pb-3 last:border-0 last:pb-0"
              >
                <div>
                  <div className="font-bold">{c.caseNumber}</div>
                  <div className="text-sm text-(--text-muted)">
                    {c.company.name} · {formatNumber(c.weightTons)}{' '}
                    {t('common.tons')} · {c.numberOfTrucks}{' '}
                    {t('allocation.units')}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <StatusBadge status={c.status} />
                    <StatusBadge status={c.allocationStatus} />
                  </div>
                </div>
                <Link to={`/allocation/${c.id}`}>
                  <Button variant="secondary">
                    {t('allocation.openWorkspace')}
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { queueApi } from '@/services/endpoints';
import {
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import { QueueMonitoringBadge } from '@/components/queue/QueueWidgets';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';

export function QueueOperationsDashboardPage() {
  const { t } = useTranslation();
  const dash = useQuery({
    queryKey: ['queue-ops-dashboard'],
    queryFn: () => queueApi.operationsDashboard(),
    refetchInterval: 30_000,
  });
  const mon = useQuery({
    queryKey: ['queue-ops-monitoring'],
    queryFn: () => queueApi.operationsMonitoring(),
    refetchInterval: 30_000,
  });

  if (dash.isLoading) return <Skeleton className="h-64 w-full" />;
  if (dash.isError) return <ErrorState message={t('common.loadError')} />;

  const cards = (dash.data?.cards ?? {}) as Record<string, number>;
  const byType = (dash.data?.vehiclesByType ?? []) as Array<{
    vehicleType: string;
    depth: number;
  }>;
  const capacity = (mon.data?.capacityProblems ?? {}) as {
    openIndividualSlots?: number;
    standingVehicles?: number;
    shortage?: number;
  };

  return (
    <div>
      <PageHeader
        title={t('queueOps.dashboardTitle')}
        description={t('queueOps.dashboardDescription')}
        actions={
          <Link
            to="/queue/operations"
            className="inline-flex min-h-11 items-center rounded-xl border border-(--border) bg-(--surface) px-4 text-[13px] font-bold transition hover:-translate-y-0.5 hover:border-(--accent) hover:text-(--accent)"
          >
            {t('queueOps.boardTitle')}
          </Link>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t('queueOps.cards.waiting')}
          value={formatNumber(cards.waitingVehicles ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.called')}
          value={formatNumber(cards.calledVehicles ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.ready')}
          value={formatNumber(cards.readyForLoading ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.loading')}
          value={formatNumber(cards.loadingVehicles ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.documentIssued')}
          value={formatNumber(cards.documentIssued ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.expired')}
          value={formatNumber(cards.expiredCalls ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.cancelledToday')}
          value={formatNumber(cards.cancelledToday ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.avgWait')}
          value={`${Math.round((cards.averageWaitingSeconds ?? 0) / 60)}m`}
        />
        <StatCard
          label={t('queueOps.cards.avgLoading')}
          value={`${Math.round((cards.averageLoadingSeconds ?? 0) / 60)}m`}
        />
        <StatCard
          label={t('queueOps.cards.completedToday')}
          value={formatNumber(cards.todaysCompleted ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.entriesToday')}
          value={formatNumber(cards.todaysQueueEntries ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.avgLength')}
          value={formatNumber(cards.averageQueueLength ?? 0)}
        />
        <StatCard
          label={t('queueOps.cards.utilization')}
          value={`${cards.queueUtilizationPercent ?? 0}%`}
        />
        <StatCard
          label={t('queueOps.cards.activeVehicles')}
          value={formatNumber(cards.activeVehicles ?? 0)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 flex items-center gap-3 text-lg font-extrabold">
            <span className="h-6 w-1 rounded-full bg-(--accent)" />
            {t('queue.depthLive')}
          </h2>
          {!byType.length ? (
            <EmptyState message={t('queue.depthEmpty')} />
          ) : (
            <TableShell>
              <thead>
                <Tr>
                  <Th>{t('common.type')}</Th>
                  <Th>{t('queue.waitingVehicles')}</Th>
                </Tr>
              </thead>
              <tbody>
                {byType.map((r) => (
                  <Tr key={r.vehicleType}>
                    <Td>{enumLabel(t, 'vehicleTypes', r.vehicleType)}</Td>
                    <Td>
                      <span dir="ltr">{formatNumber(r.depth)}</span>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 flex items-center gap-3 text-lg font-extrabold">
            <span className="h-6 w-1 rounded-full bg-(--accent)" />
            {t('queueOps.monitoring')}
          </h2>
          <div className="mb-3 space-y-1 text-sm text-(--text-muted)">
            <div>
              {t('queueOps.capacity.open')}:{' '}
              <strong>{capacity.openIndividualSlots ?? 0}</strong>
            </div>
            <div>
              {t('queueOps.capacity.standing')}:{' '}
              <strong>{capacity.standingVehicles ?? 0}</strong>
            </div>
            <div>
              {t('queueOps.capacity.shortage')}:{' '}
              <strong>{capacity.shortage ?? 0}</strong>
            </div>
          </div>
          <div className="space-y-2">
            {((mon.data?.longWaitingVehicles as unknown[]) ?? [])
              .slice(0, 5)
              .map((row, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-(--border-soft) px-3 py-2 text-sm"
                >
                  <span>
                    {(row as { plateNumber?: string }).plateNumber ?? '—'}
                  </span>
                  <QueueMonitoringBadge
                    flags={(row as { flags?: object }).flags as never}
                  />
                </div>
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

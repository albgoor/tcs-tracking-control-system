import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { queueApi } from '@/services/endpoints';
import {
  Card,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';

export function QueueStatisticsPage() {
  const { t } = useTranslation();
  const stats = useQuery({
    queryKey: ['queue-ops-statistics'],
    queryFn: () => queueApi.operationsStatistics(),
  });

  if (stats.isLoading) return <Skeleton className="h-64 w-full" />;
  if (stats.isError) return <ErrorState message={t('common.loadError')} />;

  const data = stats.data ?? {};
  const peakHours = (data.peakHours as Array<{ hour: number; count: number }>) ?? [];
  const maxPeak = Math.max(1, ...peakHours.map((h) => h.count));
  const typeDist =
    (data.vehicleTypeDistribution as Array<{
      vehicleType: string;
      count: number;
    }>) ?? [];
  const outcomes = (data.offerOutcomes as Record<string, number>) ?? {};

  return (
    <div>
      <PageHeader
        title={t('queueOps.statisticsTitle')}
        description={t('queueOps.statisticsDescription')}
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
          label={t('queueOps.stats.avgWait')}
          value={`${Math.round(Number(data.averageWaitingSeconds ?? 0) / 60)}m`}
        />
        <StatCard
          label={t('queueOps.stats.avgConfirm')}
          value={`${Math.round(Number(data.averageConfirmationSeconds ?? 0) / 60)}m`}
        />
        <StatCard
          label={t('queueOps.stats.avgLoading')}
          value={`${Math.round(Number(data.averageLoadingSeconds ?? 0) / 60)}m`}
        />
        <StatCard
          label={t('queueOps.stats.throughput')}
          value={formatNumber(Number(data.dailyThroughput ?? 0))}
        />
        <StatCard
          label={t('queueOps.stats.cancelledPct')}
          value={`${data.cancelledPercentage ?? 0}%`}
        />
        <StatCard
          label={t('queueOps.stats.expiredPct')}
          value={`${data.expiredPercentage ?? 0}%`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-bold">{t('queueOps.stats.peakHours')}</h2>
          <div className="flex h-40 items-end gap-1">
            {peakHours.map((h) => (
              <div
                key={h.hour}
                className="flex flex-1 flex-col items-center justify-end gap-1"
                title={`${h.hour}:00 — ${h.count}`}
              >
                <div
                  className="w-full rounded-t bg-(--accent)"
                  style={{
                    height: `${Math.max(4, (h.count / maxPeak) * 100)}%`,
                  }}
                />
                <span className="text-[9px] text-(--text-subtle)">{h.hour}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">
            {t('queueOps.stats.typeDist')}
          </h2>
          <TableShell>
            <thead>
              <Tr>
                <Th>{t('common.type')}</Th>
                <Th>{t('common.number')}</Th>
              </Tr>
            </thead>
            <tbody>
              {typeDist.map((r) => (
                <Tr key={r.vehicleType}>
                  <Td>{enumLabel(t, 'vehicleTypes', r.vehicleType)}</Td>
                  <Td>
                    <span dir="ltr">{formatNumber(r.count)}</span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableShell>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div>
              {t('queueOps.stats.accepted')}: {outcomes.accepted ?? 0}
            </div>
            <div>
              {t('queueOps.stats.declined')}: {outcomes.declined ?? 0}
            </div>
            <div>
              {t('queueOps.stats.expired')}: {outcomes.expired ?? 0}
            </div>
            <div>
              {t('queueOps.stats.skipped')}: {outcomes.skipped ?? 0}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

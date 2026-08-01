import { useTranslation } from 'react-i18next';
import { Skeleton, StatCard } from '@/components/ui';
import { formatNumber } from '@/utils/format';
import type { OpsDashboardCards } from '@/components/queue/opsTypes';

function minutesLabel(seconds?: number) {
  return `${Math.round((seconds ?? 0) / 60)}m`;
}

export function OpsKpiStrip({
  cards,
  loading,
}: {
  cards: OpsDashboardCards;
  loading?: boolean;
}) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-32 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
        label={t('queueOps.cards.completedToday')}
        value={formatNumber(cards.todaysCompleted ?? 0)}
      />
      <StatCard
        label={t('queueOps.cards.cancelledToday')}
        value={formatNumber(cards.cancelledToday ?? 0)}
      />
      <StatCard
        label={t('queueOps.cards.expired')}
        value={formatNumber(cards.expiredCalls ?? 0)}
      />
      <StatCard
        label={t('queueOps.cards.avgWait')}
        value={<span dir="ltr">{minutesLabel(cards.averageWaitingSeconds)}</span>}
      />
      <StatCard
        label={t('queueOps.cards.avgLoading')}
        value={<span dir="ltr">{minutesLabel(cards.averageLoadingSeconds)}</span>}
      />
      <StatCard
        label={t('queueOps.cards.activeVehicles')}
        value={formatNumber(cards.activeVehicles ?? 0)}
      />
    </div>
  );
}

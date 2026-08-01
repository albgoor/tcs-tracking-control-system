import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ListOrdered } from 'lucide-react';
import { queueApi } from '@/services/endpoints';
import {
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';

export function QueueDepthPage() {
  const { t } = useTranslation();
  const depth = useQuery({
    queryKey: ['queue-depth'],
    queryFn: () => queueApi.depth(),
    refetchInterval: 30_000,
  });

  return (
    <div>
      <PageHeader
        title={t('queue.depthTitle')}
        description={t('queue.depthDescription')}
      />
      {depth.isLoading ? <Skeleton className="h-48" /> : null}
      {depth.isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => depth.refetch()}
          retryLabel={t('common.retry')}
        />
      ) : null}
      {depth.data ? (
        <Card className="p-0">
          <div className="flex items-center gap-3 border-b border-(--border-soft) p-5">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-(--accent-soft) text-(--accent)">
              <ListOrdered size={20} />
            </div>
            <div>
              <div className="font-bold">{t('queue.depthLive')}</div>
              <div className="text-sm text-(--text-muted)">
                {t('queue.depthHint')}
              </div>
            </div>
          </div>
          {!depth.data.length ? (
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
                {depth.data.map((row) => (
                  <Tr key={row.vehicleType}>
                    <Td>{enumLabel(t, 'vehicleTypes', row.vehicleType)}</Td>
                    <Td>
                      <span dir="ltr">{formatNumber(row.depth)}</span>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>
      ) : null}
    </div>
  );
}

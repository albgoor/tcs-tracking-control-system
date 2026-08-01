import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Clock3, FileText, ShieldCheck, Truck } from 'lucide-react';
import { vehiclesApi } from '@/services/endpoints';
import {
  Badge,
  EmptyState,
  ErrorState,
  IconAvatar,
  LoadingState,
  Skeleton,
  StatCard,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import { DetailRow, DetailSection, TimelineList } from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate, formatNumber } from '@/utils/format';

type RelatedCase = {
  id: string;
  caseNumber?: string;
  requestNumber?: string;
  cargoName?: string;
};
export type VehicleDetailModel = {
  id: string;
  plateNumber: string;
  vehicleType: string;
  status: string;
  capacityTons?: number | string | null;
  manufactureYear?: number;
  company?: { name: string } | null;
  ownerUser?: { fullName: string } | null;
  trailer?: {
    trailerNumber: string;
    trailerType?: string;
    bodyType?: string;
  } | null;
};
type Summary = {
  flags: Record<string, boolean>;
  counts: { permits: number; documents: number; historyEvents: number };
};
type HistoryEvent = {
  id: string;
  eventType: string;
  eventTitle?: string;
  title?: string;
  occurredAt: string;
};
type Permit = {
  id: string;
  permitNumber: string;
  status: string;
  transportRequest?: RelatedCase;
};
type Document = {
  id: string;
  documentNumber: string;
  status: string;
  permit?: { permitNumber: string };
  transportRequest?: RelatedCase;
};
type QueueEntry = {
  id: string;
  status: string;
  createdAt: string;
  transportRequest?: RelatedCase;
};
type QueueOffer = {
  id: string;
  status: string;
  createdAt: string;
  transportRequest?: RelatedCase;
};
type Allocation = {
  id: string;
  status: string;
  createdAt: string;
  transportRequest?: RelatedCase;
  driverUser?: { fullName: string } | null;
};

function caseLabel(item?: RelatedCase) {
  return item?.caseNumber || item?.requestNumber || '—';
}

function CaseLink({ item }: { item?: RelatedCase }) {
  if (!item?.id) return <>—</>;
  return (
    <Link
      className="font-semibold text-(--accent) hover:underline"
      to={`/transport-requests/${item.id}`}
    >
      {caseLabel(item)}
    </Link>
  );
}

function RelatedTables({
  title,
  empty,
  hasItems,
  headers,
  rows,
}: {
  title: string;
  empty: string;
  hasItems: boolean;
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <DetailSection title={title}>
      {!hasItems ? (
        <EmptyState message={empty} />
      ) : (
        <TableShell>
          <thead>
            <Tr>
              {headers.map((header) => (
                <Th key={header}>{header}</Th>
              ))}
            </Tr>
          </thead>
          <tbody>
            {rows.map((cells, index) => (
              <Tr key={index}>
                {cells.map((cell, cellIndex) => (
                  <Td key={cellIndex}>{cell}</Td>
                ))}
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </DetailSection>
  );
}

export function useVehicleDetail(id: string, enabled = true) {
  const vehicleQuery = useQuery({
    queryKey: ['vehicle', id],
    queryFn: () => vehiclesApi.get(id) as Promise<VehicleDetailModel>,
    enabled: enabled && Boolean(id),
  });
  const summaryQuery = useQuery({
    queryKey: ['vehicle-summary', id],
    queryFn: () => vehiclesApi.summary(id) as Promise<Summary>,
    enabled: enabled && Boolean(id),
  });
  const historyQuery = useQuery({
    queryKey: ['vehicle-history', id],
    queryFn: () => vehiclesApi.history(id, { page: 1, limit: 50 }),
    enabled: enabled && Boolean(id),
  });
  const permitsQuery = useQuery({
    queryKey: ['vehicle-permits', id],
    queryFn: () => vehiclesApi.permits(id) as Promise<{ items: Permit[] }>,
    enabled: enabled && Boolean(id),
  });
  const documentsQuery = useQuery({
    queryKey: ['vehicle-documents', id],
    queryFn: () => vehiclesApi.documents(id) as Promise<{ items: Document[] }>,
    enabled: enabled && Boolean(id),
  });
  const queueQuery = useQuery({
    queryKey: ['vehicle-queue-history', id],
    queryFn: () =>
      vehiclesApi.queueHistory(id) as Promise<{
        entries: QueueEntry[];
        offers: QueueOffer[];
      }>,
    enabled: enabled && Boolean(id),
  });
  const allocationsQuery = useQuery({
    queryKey: ['vehicle-allocations', id],
    queryFn: () =>
      vehiclesApi.allocations(id) as Promise<{ allocations: Allocation[] }>,
    enabled: enabled && Boolean(id),
  });

  return {
    vehicleQuery,
    summaryQuery,
    historyQuery,
    permitsQuery,
    documentsQuery,
    queueQuery,
    allocationsQuery,
  };
}

export function VehicleOverviewPanel({
  vehicle,
  summary,
}: {
  vehicle: VehicleDetailModel;
  summary?: Summary;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <IconAvatar tone="success" size="lg">
          <Truck size={24} />
        </IconAvatar>
        <div>
          <div className="text-lg font-black">
            {enumLabel(t, 'vehicleTypes', vehicle.vehicleType)}
          </div>
          <div className="mt-1 text-sm text-(--text-muted)">
            {vehicle.company?.name || vehicle.ownerUser?.fullName || '—'}
            {vehicle.trailer?.trailerNumber
              ? ` · ${vehicle.trailer.trailerNumber}`
              : ''}
          </div>
        </div>
        <StatusBadge status={vehicle.status} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label={t('vehicleHistory.permits')}
          value={formatNumber(summary?.counts.permits ?? 0)}
          icon={<ShieldCheck size={22} />}
          tone="info"
        />
        <StatCard
          label={t('vehicleHistory.documents')}
          value={formatNumber(summary?.counts.documents ?? 0)}
          icon={<FileText size={22} />}
          tone="success"
        />
        <StatCard
          label={t('vehicleHistory.historyEvents')}
          value={formatNumber(summary?.counts.historyEvents ?? 0)}
          icon={<Clock3 size={22} />}
          tone="warning"
        />
      </div>

      <DetailSection title={t('overlay.overview')}>
        <DetailRow label={t('vehicles.plate')} value={vehicle.plateNumber} />
        <DetailRow
          label={t('common.type')}
          value={enumLabel(t, 'vehicleTypes', vehicle.vehicleType)}
        />
        <DetailRow
          label={t('vehicles.manufactureYear')}
          value={vehicle.manufactureYear ?? '—'}
        />
        <DetailRow
          label={t('vehicles.capacity')}
          value={vehicle.capacityTons ?? '—'}
        />
        <DetailRow
          label={t('vehicles.trailer')}
          value={vehicle.trailer?.trailerNumber ?? '—'}
        />
      </DetailSection>

      <DetailSection title={t('vehicleHistory.operationalSummary')}>
        <div className="flex flex-wrap gap-2">
          {Object.entries(summary?.flags ?? {}).map(([key, active]) => (
            <Badge key={key} tone={active ? 'success' : 'default'}>
              {t(`vehicleHistory.flags.${key}`)}
            </Badge>
          ))}
          {!Object.keys(summary?.flags ?? {}).length ? (
            <span className="text-sm text-(--text-muted)">{t('common.none')}</span>
          ) : null}
        </div>
      </DetailSection>
    </div>
  );
}

export function VehicleHistoryPanel({
  events,
  loading,
}: {
  events: HistoryEvent[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return <Skeleton className="h-28" />;
  return (
    <TimelineList
      empty={t('vehicleHistory.emptyHistory')}
      items={events.map((event) => ({
        id: event.id,
        title:
          event.eventTitle ||
          event.title ||
          t(`vehicleHistory.events.${event.eventType}`, {
            defaultValue: event.eventType,
          }),
        timestamp: formatDate(event.occurredAt),
      }))}
    />
  );
}

export function VehiclePermitsPanel({
  permits,
  loading,
}: {
  permits: Permit[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return <LoadingState rows={3} />;
  return (
    <RelatedTables
      title={t('vehicleHistory.permits')}
      empty={t('vehicleHistory.emptyPermits')}
      hasItems={permits.length > 0}
      headers={[t('permits.permitNumber'), t('permits.case'), t('common.status')]}
      rows={permits.map((permit) => [
        <Link
          key={permit.id}
          className="font-semibold text-(--accent) hover:underline"
          to={`/permits/${permit.id}`}
        >
          {permit.permitNumber}
        </Link>,
        <CaseLink item={permit.transportRequest} />,
        <StatusBadge status={permit.status} />,
      ])}
    />
  );
}

export function VehicleDocumentsPanel({
  documents,
  loading,
}: {
  documents: Document[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return <LoadingState rows={3} />;
  return (
    <RelatedTables
      title={t('vehicleHistory.documents')}
      empty={t('vehicleHistory.emptyDocuments')}
      hasItems={documents.length > 0}
      headers={[
        t('documents.documentNumber'),
        t('permits.permitNumber'),
        t('common.status'),
      ]}
      rows={documents.map((document) => [
        <Link
          key={document.id}
          className="font-semibold text-(--accent) hover:underline"
          to={`/documents/${document.id}`}
        >
          {document.documentNumber}
        </Link>,
        document.permit?.permitNumber ?? '—',
        <StatusBadge status={document.status} />,
      ])}
    />
  );
}

export function VehicleQueuePanel({
  entries,
  offers,
  loading,
}: {
  entries: QueueEntry[];
  offers: QueueOffer[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return <LoadingState rows={3} />;
  return (
    <RelatedTables
      title={t('vehicleHistory.queueHistory')}
      empty={t('vehicleHistory.emptyQueue')}
      hasItems={entries.length + offers.length > 0}
      headers={[
        t('vehicleHistory.kind'),
        t('requests.caseNumber'),
        t('common.status'),
        t('requests.createdAt'),
      ]}
      rows={[
        ...entries.map((entry) => [
          t('vehicleHistory.entry'),
          <CaseLink item={entry.transportRequest} />,
          <StatusBadge status={entry.status} />,
          formatDate(entry.createdAt),
        ]),
        ...offers.map((offer) => [
          t('vehicleHistory.offer'),
          <CaseLink item={offer.transportRequest} />,
          <StatusBadge status={offer.status} />,
          formatDate(offer.createdAt),
        ]),
      ]}
    />
  );
}

export function VehicleAllocationsPanel({
  allocations,
  loading,
}: {
  allocations: Allocation[];
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return <LoadingState rows={3} />;
  return (
    <RelatedTables
      title={t('vehicleHistory.allocations')}
      empty={t('vehicleHistory.emptyAllocations')}
      hasItems={allocations.length > 0}
      headers={[
        t('requests.caseNumber'),
        t('queue.driver'),
        t('common.status'),
        t('requests.createdAt'),
      ]}
      rows={allocations.map((allocation) => [
        <CaseLink item={allocation.transportRequest} />,
        allocation.driverUser?.fullName ?? '—',
        <StatusBadge status={allocation.status} />,
        formatDate(allocation.createdAt),
      ])}
    />
  );
}

/** Full detail body for page host or drawer (all sections). */
export function VehicleDetailContent({ id }: { id: string }) {
  const { t } = useTranslation();
  const {
    vehicleQuery,
    summaryQuery,
    historyQuery,
    permitsQuery,
    documentsQuery,
    queueQuery,
    allocationsQuery,
  } = useVehicleDetail(id);

  if (vehicleQuery.isLoading) {
    return <Skeleton className="h-72 w-full" />;
  }
  if (vehicleQuery.isError || !vehicleQuery.data) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => vehicleQuery.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }

  const vehicle = vehicleQuery.data;
  const events = (historyQuery.data?.items as HistoryEvent[] | undefined) ?? [];
  const permits = permitsQuery.data?.items ?? [];
  const documents = documentsQuery.data?.items ?? [];
  const entries = queueQuery.data?.entries ?? [];
  const offers = queueQuery.data?.offers ?? [];
  const allocations = allocationsQuery.data?.allocations ?? [];

  return (
    <div className="space-y-6">
      <VehicleOverviewPanel vehicle={vehicle} summary={summaryQuery.data} />
      <DetailSection title={t('vehicleHistory.timeline')}>
        <VehicleHistoryPanel events={events} loading={historyQuery.isLoading} />
      </DetailSection>
      <VehiclePermitsPanel permits={permits} loading={permitsQuery.isLoading} />
      <VehicleDocumentsPanel
        documents={documents}
        loading={documentsQuery.isLoading}
      />
      <VehicleQueuePanel
        entries={entries}
        offers={offers}
        loading={queueQuery.isLoading}
      />
      <VehicleAllocationsPanel
        allocations={allocations}
        loading={allocationsQuery.isLoading}
      />
    </div>
  );
}

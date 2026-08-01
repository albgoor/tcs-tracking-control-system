import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pencil } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { EntityDetailsDrawer } from '@/components/overlays';
import {
  useVehicleDetail,
  VehicleAllocationsPanel,
  VehicleDocumentsPanel,
  VehicleHistoryPanel,
  VehicleOverviewPanel,
  VehiclePermitsPanel,
  VehicleQueuePanel,
} from '@/components/vehicles/VehicleDetailContent';
import { DetailSection } from '@/components/overlays';
import { useState } from 'react';

export function VehicleDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const {
    vehicleQuery,
    summaryQuery,
    historyQuery,
    permitsQuery,
    documentsQuery,
    queueQuery,
    allocationsQuery,
  } = useVehicleDetail(id, Boolean(id));

  const vehicle = vehicleQuery.data;
  const events = (historyQuery.data?.items as Array<{
    id: string;
    eventType: string;
    eventTitle?: string;
    title?: string;
    occurredAt: string;
  }> | undefined) ?? [];

  return (
    <div>
      <PageHeader
        title={vehicle?.plateNumber ?? t('vehicles.title')}
        description={t('vehicleHistory.description')}
      />
      <EntityDetailsDrawer
        open={Boolean(id)}
        title={vehicle?.plateNumber ?? t('common.loading')}
        description={vehicle ? t('vehicleHistory.description') : undefined}
        onClose={() => navigate('/vehicles')}
        activeTab={tab}
        onTabChange={setTab}
        size="full"
        footer={
          vehicle ? (
            <Button
              variant="secondary"
              onClick={() => navigate(`/vehicles?edit=${vehicle.id}`)}
            >
              <Pencil size={16} />
              {t('common.edit')}
            </Button>
          ) : null
        }
        tabs={[
          {
            id: 'overview',
            label: t('overlay.overview'),
            content: vehicle ? (
              <VehicleOverviewPanel
                vehicle={vehicle}
                summary={summaryQuery.data}
              />
            ) : null,
          },
          {
            id: 'history',
            label: t('overlay.history'),
            content: (
              <DetailSection title={t('vehicleHistory.timeline')}>
                <VehicleHistoryPanel
                  events={events}
                  loading={historyQuery.isLoading}
                />
              </DetailSection>
            ),
          },
          {
            id: 'permits',
            label: t('overlay.permits'),
            content: (
              <VehiclePermitsPanel
                permits={permitsQuery.data?.items ?? []}
                loading={permitsQuery.isLoading}
              />
            ),
          },
          {
            id: 'documents',
            label: t('overlay.documents'),
            content: (
              <VehicleDocumentsPanel
                documents={documentsQuery.data?.items ?? []}
                loading={documentsQuery.isLoading}
              />
            ),
          },
          {
            id: 'queue',
            label: t('vehicleHistory.queueHistory'),
            content: (
              <VehicleQueuePanel
                entries={queueQuery.data?.entries ?? []}
                offers={queueQuery.data?.offers ?? []}
                loading={queueQuery.isLoading}
              />
            ),
          },
          {
            id: 'allocations',
            label: t('vehicleHistory.allocations'),
            content: (
              <VehicleAllocationsPanel
                allocations={allocationsQuery.data?.allocations ?? []}
                loading={allocationsQuery.isLoading}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

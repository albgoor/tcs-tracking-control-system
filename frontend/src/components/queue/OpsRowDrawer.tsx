import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { queueApi } from '@/services/endpoints';
import { Button, LoadingState } from '@/components/ui';
import {
  DetailRow,
  DetailSection,
  EntityDetailsDrawer,
} from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import {
  QueueMonitoringBadge,
  QueueStepBadge,
  QueueTimelinePanel,
  WaitingTimer,
} from '@/components/queue/QueueWidgets';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate, tonsLabel } from '@/utils/format';

type DetailRecord = Record<string, unknown>;

function pick<T = unknown>(detail: DetailRecord | undefined, key: string): T | undefined {
  return detail?.[key] as T | undefined;
}

function str(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

export function OpsRowDrawer({
  open,
  rowKey,
  activeTab,
  onTabChange,
  onClose,
  canMutate,
  canSupervisor,
  onCallNext,
  onSkip,
  onFinalConfirm,
  onReady,
  onCancel,
  onSuspend,
  onResume,
  onReopen,
}: {
  open: boolean;
  rowKey: string | null;
  activeTab?: string;
  onTabChange: (tab: string) => void;
  onClose: () => void;
  canMutate: boolean;
  canSupervisor: boolean;
  onCallNext: (detail: DetailRecord) => void;
  onSkip: (detail: DetailRecord) => void;
  onFinalConfirm: (detail: DetailRecord) => void;
  onReady: (detail: DetailRecord) => void;
  onCancel: (detail: DetailRecord) => void;
  onSuspend: (detail: DetailRecord) => void;
  onResume: (detail: DetailRecord) => void;
  onReopen: (detail: DetailRecord) => void;
}) {
  const { t } = useTranslation();
  const tab = activeTab ?? 'overview';
  const enabled = open && !!rowKey;

  const detailQuery = useQuery({
    queryKey: ['queue-ops-row-detail', rowKey],
    queryFn: () => queueApi.operationsRowDetail(rowKey!),
    enabled,
  });

  const detail = detailQuery.data as DetailRecord | undefined;

  const queueEntryId = pick<string>(detail, 'queueEntryId');
  const slotId = pick<string>(detail, 'slotId');
  const offerId = pick<string>(detail, 'offerId');
  const vehicleId = pick<string>(detail, 'vehicleId');
  const permitId = pick<string>(detail, 'permitId');
  const documentId = pick<string>(detail, 'documentId');
  const transportRequestId = pick<string>(detail, 'transportRequestId');
  const status = pick<string>(detail, 'status');
  const currentStep = pick<string>(detail, 'currentStep');
  const queueSuspended = pick<boolean>(detail, 'queueSuspended');

  const timelineQuery = useQuery({
    queryKey: ['queue-ops-row-timeline', queueEntryId, slotId],
    queryFn: async () => {
      if (queueEntryId) return queueApi.entryTimeline(queueEntryId);
      if (slotId) return queueApi.slotTimeline(slotId);
      return [];
    },
    enabled: enabled && tab === 'timeline' && !!(queueEntryId || slotId),
  });

  const auditQuery = useQuery({
    queryKey: ['queue-ops-row-audit', rowKey],
    queryFn: () => queueApi.operationsRowAudit(rowKey!),
    enabled: enabled && tab === 'audit',
  });

  const vehicle = (pick<DetailRecord>(detail, 'vehicle') ?? {}) as DetailRecord;
  const company = (pick<DetailRecord>(detail, 'company') ?? {}) as DetailRecord;
  const driver = (pick<DetailRecord>(detail, 'driver') ?? {}) as DetailRecord;
  const permit = (pick<DetailRecord>(detail, 'permit') ?? {}) as DetailRecord;
  const documentInfo = (pick<DetailRecord>(detail, 'document') ?? {}) as DetailRecord;
  const trailer = (pick<DetailRecord>(detail, 'trailer') ?? {}) as DetailRecord;

  const canCallNext = canMutate && !!transportRequestId;
  const canSkipAction = canMutate && !!offerId;
  const canFinal = canMutate && !!slotId && status === 'PRELIMINARY';
  const canReadyAction =
    canMutate && !!slotId && (status === 'DOCUMENT_ISSUED' || status === 'FINAL_CONFIRMED');
  const canCancelAction = canMutate && !!queueEntryId;
  const canSuspendAction = canSupervisor && !!transportRequestId && !queueSuspended;
  const canResumeAction = canSupervisor && !!transportRequestId && !!queueSuspended;
  const canReopenAction =
    canSupervisor &&
    !!queueEntryId &&
    (status === 'EXPIRED' ||
      status === 'CANCELLED' ||
      currentStep === 'EXPIRED' ||
      currentStep === 'CANCELLED');

  return (
    <EntityDetailsDrawer
      open={open}
      title={detail ? str(pick(detail, 'plateNumber')) : t('queueOps.details')}
      description={
        detail
          ? [str(pick(detail, 'requestNumber')), str(pick(detail, 'caseNumber'))]
              .filter((v) => v !== '—')
              .join(' · ') || t('queueOps.standingVehicle')
          : undefined
      }
      onClose={onClose}
      activeTab={tab}
      onTabChange={onTabChange}
      size="xl"
      footer={
        detail ? (
          <>
            {transportRequestId ? (
              <Link
                to={`/queue/${transportRequestId}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-(--border) px-4 text-sm font-semibold"
              >
                {t('requests.openQueue')}
              </Link>
            ) : null}
            {vehicleId ? (
              <Link
                to={`/vehicles/${vehicleId}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-(--border) px-4 text-sm font-semibold"
              >
                {t('overlay.vehicles')}
              </Link>
            ) : null}
            {permitId ? (
              <Link
                to={`/permits/${permitId}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-(--border) px-4 text-sm font-semibold"
              >
                {t('overlay.permits')}
              </Link>
            ) : null}
            {documentId ? (
              <Link
                to={`/documents/${documentId}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-(--border) px-4 text-sm font-semibold"
              >
                {t('overlay.documents')}
              </Link>
            ) : null}
            {canSkipAction ? (
              <Button variant="secondary" onClick={() => onSkip(detail)}>
                {t('queue.skipOffer')}
              </Button>
            ) : null}
            {canCallNext ? (
              <Button onClick={() => onCallNext(detail)}>
                {t('queueOps.callNext')}
              </Button>
            ) : null}
            {canFinal ? (
              <Button onClick={() => onFinalConfirm(detail)}>
                {t('queue.final')}
              </Button>
            ) : null}
            {canReadyAction ? (
              <Button onClick={() => onReady(detail)}>
                {t('queue.readyForLoading')}
              </Button>
            ) : null}
            {canCancelAction ? (
              <Button variant="danger" onClick={() => onCancel(detail)}>
                {t('queue.cancelPreliminary')}
              </Button>
            ) : null}
            {canSuspendAction ? (
              <Button variant="danger" onClick={() => onSuspend(detail)}>
                {t('queueOps.suspend')}
              </Button>
            ) : null}
            {canResumeAction ? (
              <Button onClick={() => onResume(detail)}>
                {t('queueOps.resume')}
              </Button>
            ) : null}
            {canReopenAction ? (
              <Button onClick={() => onReopen(detail)}>
                {t('queueOps.reopen')}
              </Button>
            ) : null}
          </>
        ) : null
      }
      tabs={[
        {
          id: 'overview',
          label: t('overlay.overview'),
          content: detailQuery.isLoading ? (
            <LoadingState rows={4} />
          ) : detail ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-(--text-muted)">{t('common.status')}</div>
                  <QueueStepBadge status={status} currentStep={currentStep} />
                </div>
                <div>
                  <div className="text-(--text-muted)">{t('queueOps.col.waiting')}</div>
                  <WaitingTimer
                    waitingSince={pick<string>(detail, 'waitingSince')}
                    waitingSeconds={pick<number>(detail, 'waitingSeconds')}
                  />
                </div>
              </div>
              <QueueMonitoringBadge flags={pick(detail, 'flags')} />
              <DetailSection title={t('overlay.vehicles')}>
                <DetailRow label={t('vehicles.plateNumber')} value={<span dir="ltr">{str(pick(detail, 'plateNumber'))}</span>} />
                <DetailRow
                  label={t('common.type')}
                  value={
                    pick(detail, 'vehicleType')
                      ? enumLabel(t, 'vehicleTypes', pick<string>(detail, 'vehicleType'))
                      : '—'
                  }
                />
                <DetailRow label={t('vehicles.capacity')} value={vehicle.capacityTons != null ? tonsLabel(vehicle.capacityTons as number) : '—'} />
                {pick(detail, 'trailerPlate') ? (
                  <DetailRow label={t('vehicles.trailer')} value={<span dir="ltr">{str(pick(detail, 'trailerPlate'))}</span>} />
                ) : null}
                {trailer.trailerType ? (
                  <DetailRow label={t('vehicles.trailerType')} value={enumLabel(t, 'trailerTypes', trailer.trailerType as string)} />
                ) : null}
              </DetailSection>
            </div>
          ) : (
            <LoadingState rows={4} />
          ),
        },
        {
          id: 'company',
          label: t('common.company'),
          content: (
            <DetailSection title={t('common.company')}>
              <DetailRow label={t('common.name')} value={str(company.name)} />
              <DetailRow
                label={t('companies.registrationNumber')}
                value={str(company.registrationNumber)}
              />
              <DetailRow label={t('common.phone')} value={str(company.phone)} />
            </DetailSection>
          ),
        },
        {
          id: 'driver',
          label: t('queue.driver'),
          content: (
            <DetailSection title={t('queue.driver')}>
              <DetailRow label={t('common.name')} value={str(driver.fullName)} />
              <DetailRow label={t('common.phone')} value={str(driver.phone)} />
              <DetailRow
                label={t('users.licenseNumber')}
                value={str(driver.licenseNumber)}
              />
            </DetailSection>
          ),
        },
        {
          id: 'cargo',
          label: t('queueOps.col.cargo'),
          content: (
            <DetailSection title={t('queueOps.col.cargo')}>
              <DetailRow label={t('requests.cargoName')} value={str(pick(detail, 'cargoName'))} />
              <DetailRow
                label={t('queueOps.col.weight')}
                value={
                  pick(detail, 'weightTons') != null
                    ? tonsLabel(pick<number>(detail, 'weightTons')!)
                    : '—'
                }
              />
              <DetailRow
                label={t('queueOps.col.zone')}
                value={str(pick(detail, 'loadingLocation'))}
              />
            </DetailSection>
          ),
        },
        {
          id: 'permit',
          label: t('overlay.permits'),
          content: (
            <DetailSection title={t('overlay.permits')}>
              <DetailRow label={t('permits.permitNumber')} value={<span dir="ltr">{str(pick(detail, 'permitNumber'))}</span>} />
              <DetailRow
                label={t('common.status')}
                value={
                  pick(detail, 'permitStatus') ? (
                    <StatusBadge status={pick<string>(detail, 'permitStatus')!} />
                  ) : (
                    '—'
                  )
                }
              />
              <DetailRow label={t('permits.expiry')} value={permit.expiresAt ? formatDate(permit.expiresAt as string) : '—'} />
            </DetailSection>
          ),
        },
        {
          id: 'document',
          label: t('overlay.documents'),
          content: (
            <DetailSection title={t('overlay.documents')}>
              <DetailRow label={t('documents.documentNumber')} value={<span dir="ltr">{str(pick(detail, 'documentNumber'))}</span>} />
              <DetailRow
                label={t('common.status')}
                value={
                  pick(detail, 'documentStatus') ? (
                    <StatusBadge status={pick<string>(detail, 'documentStatus')!} />
                  ) : (
                    '—'
                  )
                }
              />
              <DetailRow label={t('common.type')} value={str(documentInfo.printType)} />
            </DetailSection>
          ),
        },
        {
          id: 'timeline',
          label: t('queueOps.timeline'),
          content: timelineQuery.isLoading ? (
            <LoadingState rows={4} />
          ) : (
            <QueueTimelinePanel
              events={
                (timelineQuery.data as Array<{
                  id: string;
                  eventType: string;
                  title: string;
                  body?: string | null;
                  createdAt: string;
                  actorUser?: { fullName?: string } | null;
                }>) ?? []
              }
            />
          ),
        },
        {
          id: 'audit',
          label: t('overlay.history'),
          content: auditQuery.isLoading ? (
            <LoadingState rows={4} />
          ) : (
            <QueueTimelinePanel
              events={((auditQuery.data as DetailRecord[] | undefined) ?? []).map(
                (e, i) => ({
                  id: str(e.id) !== '—' ? String(e.id) : String(i),
                  eventType: str(e.action ?? e.eventType),
                  title: str(e.title ?? e.action ?? e.eventType),
                  body: e.body as string | null | undefined,
                  createdAt: String(e.createdAt ?? ''),
                  actorUser: e.actorUser as { fullName?: string } | null | undefined,
                }),
              )}
            />
          ),
        },
      ]}
    />
  );
}


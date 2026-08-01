import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  CalendarClock,
  FileCheck2,
  ListOrdered,
  MapPin,
  Package,
  Truck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useState, type ReactNode } from 'react';
import { filesApi, requestsApi } from '@/services/endpoints';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { ShipmentTimeline } from '@/components/ShipmentTimeline';
import { useAuth } from '@/contexts/useAuth';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate, formatNumber } from '@/utils/format';

const ATTACHMENT_TYPES = [
  'CUSTOMS_DECLARATION',
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'IMPORT_PERMIT',
  'EXPORT_PERMIT',
  'HAZARD_CERTIFICATE',
  'PHOTO',
  'OTHER',
] as const;

type CaseWorkspace = {
  id: string;
  requestNumber: string;
  caseNumber?: string;
  status: string;
  priority?: string;
  cargoName: string;
  cargoDescription?: string;
  packagingType?: string;
  hazardType?: string;
  hazardClassification?: string;
  temperatureRequirement?: string;
  specialHandlingInstructions?: string;
  weightTons: string | number;
  numberOfTrucks: number;
  recommendedVehicleCount?: number;
  vehicleCountOverridden?: boolean;
  recommendedVehicleType?: string;
  vehicleType: string;
  deliveryMethod?: string;
  pickupLocation: string;
  destination: string;
  loadingLocation: string;
  unloadingLocation: string;
  locationNotes?: string;
  requestedDeliveryDate?: string;
  estimatedArrivalDate?: string;
  clearanceCompanyName?: string;
  clearanceCompanyNumber?: string;
  rejectionReason?: string;
  returnNote?: string;
  createdAt?: string;
  updatedAt?: string;
  company?: {
    name: string;
    registrationNumber?: string;
    licenseNumber?: string;
    phone?: string;
    email?: string;
  };
  createdBy?: {
    fullName: string;
    phone?: string;
    email?: string;
    role?: string;
  };
  cargoCategory?: {
    code: string;
    nameEn: string;
    nameAr: string;
  };
  recommendations?: {
    allowedVehicleTypes: string[];
    allowedTrailerBodyTypes: string[];
    warnings: string[];
  };
  capacityHint?: { recommended: number; basisCapacityTons: number };
  attachments?: Array<{
    id: string;
    documentType: string;
    notes?: string;
    createdAt: string;
    file?: { originalName: string };
    uploadedBy?: { fullName: string };
  }>;
  timelineEvents?: Array<{
    id: string;
    eventType: string;
    title: string;
    body?: string;
    createdAt: string;
    actorUser?: { fullName: string };
  }>;
  approvalActions?: Array<{
    id: string;
    action: string;
    reason?: string;
    comment?: string;
    fromStatus: string;
    toStatus: string;
    createdAt: string;
    actorUser?: { fullName: string; role?: string };
  }>;
  placeholders?: {
    allocation: Record<string, unknown> | Array<Record<string, unknown>>;
    queue: Record<string, unknown>;
    permit: Record<string, unknown>;
    transportDocuments: { count: number; items: Array<Record<string, unknown>> };
    tracking: Record<string, unknown>;
  };
  auditHistory?: Array<{
    id: string;
    action: string;
    createdAt: string;
    user?: { fullName: string; role?: string };
    metadata?: unknown;
  }>;
  permit?: {
    id: string;
    permitNumber: string;
    expiryDate: string;
    status: string;
  };
};

function DlRow({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-(--border-soft) pb-3 last:border-0">
      <dt className="text-(--text-muted)">{label}</dt>
      <dd className="text-end font-semibold">{value ?? '—'}</dd>
    </div>
  );
}

export function TransportRequestDetailPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [docType, setDocType] =
    useState<(typeof ATTACHMENT_TYPES)[number]>('CUSTOMS_DECLARATION');
  const [reasonDialog, setReasonDialog] = useState<'reject' | 'return' | null>(
    null,
  );
  const [reasonText, setReasonText] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['transport-request', id],
    queryFn: () => requestsApi.get(id),
    enabled: !!id,
  });

  const actionMutation = useMutation({
    mutationFn: async (action: string) => {
      if (action === 'submit') return requestsApi.submit(id);
      if (action === 'startReview') return requestsApi.startReview(id);
      if (action === 'approve') return requestsApi.approve(id);
      if (action === 'cancel') return requestsApi.cancel(id);
      if (action === 'reject') {
        if (!reasonText.trim()) throw new Error(t('common.reasonRequired'));
        return requestsApi.reject(id, reasonText.trim());
      }
      if (action === 'return') {
        return requestsApi.returnForRevision(id, {
          note: reasonText.trim() || undefined,
        });
      }
      return null;
    },
    onSuccess: () => {
      toast.success(t('requests.updated'));
      qc.invalidateQueries({ queryKey: ['transport-request', id] });
      setReasonDialog(null);
      setReasonText('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const uploaded = await filesApi.upload(file);
      return requestsApi.addAttachment(id, {
        fileId: uploaded.id,
        documentType: docType,
      });
    },
    onSuccess: () => {
      toast.success(t('requests.fileUploaded'));
      qc.invalidateQueries({ queryKey: ['transport-request', id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64" />;
  if (isError) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }
  if (!data) return <EmptyState message={t('requests.noData')} />;

  const request = data as CaseWorkspace;
  const categoryLabel = request.cargoCategory
    ? i18n.language === 'ar'
      ? `${request.cargoCategory.nameAr} (${request.cargoCategory.nameEn})`
      : `${request.cargoCategory.nameEn} (${request.cargoCategory.nameAr})`
    : '—';

  const canEditAttachments =
    request.status === 'DRAFT' ||
    request.status === 'RETURNED_FOR_REVISION' ||
    (hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR') &&
      (request.status === 'PENDING' || request.status === 'UNDER_REVIEW'));

  const allocation = request.placeholders?.allocation as
    | {
        status?: string;
        readyForQueue?: boolean;
        slots?: Array<Record<string, unknown>>;
        plan?: unknown;
      }
    | undefined;
  const allocationSlots = Array.isArray(allocation?.slots)
    ? allocation.slots
    : Array.isArray(allocation)
      ? (allocation as unknown as Array<Record<string, unknown>>)
      : null;
  const showOpenAllocation =
    ['APPROVED', 'ASSIGNED'].includes(request.status) &&
    hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR', 'TRANSPORT_COMPANY');

  return (
    <div>
      <PageHeader
        title={request.caseNumber || request.requestNumber}
        description={`${request.company?.name || t('common.company')} · ${request.cargoName}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {(request.status === 'DRAFT' ||
              request.status === 'RETURNED_FOR_REVISION') &&
            hasRole('ADMIN', 'TRANSPORT_COMPANY', 'INDIVIDUAL_CARRIER') ? (
              <Button onClick={() => actionMutation.mutate('submit')}>
                {t('requests.submit')}
              </Button>
            ) : null}
            {request.status === 'PENDING' &&
            hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR') ? (
              <Button
                variant="secondary"
                onClick={() => actionMutation.mutate('startReview')}
              >
                {t('requests.startReview')}
              </Button>
            ) : null}
            {(request.status === 'PENDING' ||
              request.status === 'UNDER_REVIEW') &&
            hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR') ? (
              <>
                <Button onClick={() => actionMutation.mutate('approve')}>
                  {t('requests.approve')}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => setReasonDialog('reject')}
                >
                  {t('requests.reject')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setReasonDialog('return')}
                >
                  {t('requests.return')}
                </Button>
              </>
            ) : null}
            {showOpenAllocation ? (
              <Link to={`/allocation/${id}`}>
                <Button variant="secondary">
                  <Truck size={17} />
                  {t('allocation.openWorkspace')}
                </Button>
              </Link>
            ) : null}
            {['APPROVED', 'ASSIGNED'].includes(request.status) ? (
              <Link to={`/queue/${id}`}>
                <Button>
                  <ListOrdered size={17} />
                  {t('requests.openQueue')}
                </Button>
              </Link>
            ) : null}
          </div>
        }
      />

      <Card className="mb-6 overflow-hidden p-0">
        <div className="flex flex-wrap items-start justify-between gap-5 p-6">
          <div>
            <div className="text-xs text-(--text-subtle)" dir="ltr">
              {request.requestNumber}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <StatusBadge status={request.status} />
              {request.priority ? (
                <span className="text-xs font-bold uppercase">
                  {enumLabel(t, 'casePriorities', request.priority)}
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm text-(--text-muted)">
              <Package size={17} className="text-(--accent)" />
              {request.cargoName}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-3xl font-black">
                {formatNumber(request.weightTons)}
              </span>
              <span className="text-sm text-(--text-muted)">
                {t('requests.weight')}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-(--surface-muted) px-4 py-3">
            <Truck className="text-(--accent)" size={22} />
            <div>
              <div className="font-black">
                {formatNumber(request.numberOfTrucks)}
              </div>
              <div className="text-xs text-(--text-muted)">
                {enumLabel(t, 'vehicleTypes', request.vehicleType)}
              </div>
            </div>
          </div>
        </div>
        <div className="grid gap-px bg-(--border-soft) md:grid-cols-[1fr_auto_1fr]">
          <div className="bg-(--surface-muted) p-5">
            <div className="text-xs font-bold uppercase tracking-wide text-(--text-subtle)">
              {t('common.origin')}
            </div>
            <div className="mt-2 flex items-center gap-2 font-bold">
              <MapPin size={17} className="text-(--accent)" />
              {request.loadingLocation}
            </div>
          </div>
          <div className="hidden place-items-center bg-(--surface-muted) px-4 text-(--accent) md:grid">
            <ArrowLeftRight
              className={i18n.language === 'ar' ? 'rotate-180' : ''}
              size={20}
            />
          </div>
          <div className="bg-(--surface-muted) p-5">
            <div className="text-xs font-bold uppercase tracking-wide text-(--text-subtle)">
              {t('common.destination')}
            </div>
            <div className="mt-2 flex items-center gap-2 font-bold">
              <MapPin size={17} className="text-(--accent)" />
              {request.unloadingLocation}
            </div>
          </div>
        </div>
      </Card>

      <ShipmentTimeline status={request.status} />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionHeader')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow label={t('requests.caseNumber')} value={request.caseNumber} />
            <DlRow label={t('requests.requestNumber')} value={request.requestNumber} />
            <DlRow
              label={t('requests.deliveryMethod')}
              value={enumLabel(t, 'deliveryMethods', request.deliveryMethod)}
            />
            <DlRow
              label={t('requests.createdAt')}
              value={request.createdAt ? formatDate(request.createdAt) : '—'}
            />
            <DlRow
              label={t('requests.updatedAt')}
              value={request.updatedAt ? formatDate(request.updatedAt) : '—'}
            />
            {request.returnNote ? (
              <DlRow label={t('requests.returnNote')} value={request.returnNote} />
            ) : null}
            {request.rejectionReason ? (
              <DlRow label={t('requests.rejection')} value={request.rejectionReason} />
            ) : null}
          </dl>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionCompany')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow label={t('common.company')} value={request.company?.name} />
            <DlRow
              label={t('requests.registrationNumber')}
              value={request.company?.registrationNumber}
            />
            <DlRow
              label={t('requests.licenseNumber')}
              value={request.company?.licenseNumber}
            />
            <DlRow
              label={t('requests.contactPerson')}
              value={request.createdBy?.fullName}
            />
            <DlRow label={t('common.phone')} value={request.createdBy?.phone || request.company?.phone} />
            <DlRow label={t('common.email')} value={request.createdBy?.email || request.company?.email} />
          </dl>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionCargo')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow label={t('requests.category')} value={categoryLabel} />
            <DlRow label={t('requests.packagingType')} value={request.packagingType} />
            <DlRow
              label={t('requests.hazardClassification')}
              value={request.hazardClassification || request.hazardType}
            />
            <DlRow
              label={t('requests.temperatureRequirement')}
              value={request.temperatureRequirement}
            />
            <DlRow
              label={t('requests.specialHandling')}
              value={request.specialHandlingInstructions}
            />
            <DlRow label={t('requests.cargoDescription')} value={request.cargoDescription} />
          </dl>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionRoute')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow label={t('requests.pickup')} value={request.pickupLocation} />
            <DlRow label={t('requests.destination')} value={request.destination} />
            <DlRow
              label={t('requests.requestedDeliveryDate')}
              value={
                request.requestedDeliveryDate
                  ? formatDate(request.requestedDeliveryDate)
                  : '—'
              }
            />
            <DlRow
              label={t('requests.estimatedArrivalDate')}
              value={
                request.estimatedArrivalDate
                  ? formatDate(request.estimatedArrivalDate)
                  : '—'
              }
            />
            <DlRow label={t('requests.locationNotes')} value={request.locationNotes} />
          </dl>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.compatibilityHints')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow
              label={t('requests.recommendedVehicle')}
              value={enumLabel(
                t,
                'vehicleTypes',
                request.recommendedVehicleType || request.vehicleType,
              )}
            />
            <DlRow
              label={t('requests.allowedVehicles')}
              value={
                request.recommendations?.allowedVehicleTypes
                  ?.map((v) => enumLabel(t, 'vehicleTypes', v))
                  .join(', ') || '—'
              }
            />
            <DlRow
              label={t('requests.recommendedCount')}
              value={
                request.recommendedVehicleCount ??
                request.capacityHint?.recommended
              }
            />
            <DlRow
              label={t('requests.overrideVehicleCount')}
              value={request.vehicleCountOverridden ? t('common.yes') : t('common.no')}
            />
          </dl>
          {request.recommendations?.warnings?.length ? (
            <ul className="mt-3 list-disc ps-5 text-sm font-medium text-(--warning)">
              {request.recommendations.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="text-lg font-black">{t('requests.sectionAttachments')}</div>
          </div>
          {canEditAttachments ? (
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Field label={t('requests.attachmentType')}>
                <Select
                  value={docType}
                  onChange={(e) =>
                    setDocType(e.target.value as (typeof ATTACHMENT_TYPES)[number])
                  }
                >
                  {ATTACHMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {enumLabel(t, 'caseAttachmentTypes', type)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('requests.uploadAttachment')}>
                <Input
                  type="file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadMutation.mutate(file);
                  }}
                />
              </Field>
            </div>
          ) : null}
          <ul className="space-y-3 text-sm">
            {(request.attachments || []).map((a) => (
              <li
                key={a.id}
                className="rounded-xl border border-(--border-soft) p-3"
              >
                <div className="font-bold">
                  {enumLabel(t, 'caseAttachmentTypes', a.documentType)}
                </div>
                <div className="text-(--text-muted)">
                  {a.file?.originalName} · {a.uploadedBy?.fullName || '—'} ·{' '}
                  {formatDate(a.createdAt)}
                </div>
              </li>
            ))}
            {!request.attachments?.length ? (
              <li className="text-(--text-muted)">{t('requests.noAttachments')}</li>
            ) : null}
          </ul>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.approvalHistory')}</div>
          <ul className="space-y-3 text-sm">
            {(request.approvalActions || []).map((a) => (
              <li key={a.id} className="border-b border-(--border-soft) pb-3">
                <div className="font-bold">
                  {a.action} · {a.actorUser?.fullName}
                </div>
                <div className="text-(--text-muted)">
                  {enumLabel(t, 'statuses', a.fromStatus)}{' '}
                  <ArrowLeftRight
                    className="mx-1 inline align-middle text-(--text-subtle)"
                    size={14}
                    aria-hidden="true"
                  />{' '}
                  {enumLabel(t, 'statuses', a.toStatus)} · {formatDate(a.createdAt)}
                </div>
                {a.reason || a.comment ? (
                  <div className="mt-1">{a.reason || a.comment}</div>
                ) : null}
              </li>
            ))}
            {!request.approvalActions?.length ? (
              <li className="text-(--text-muted)">{t('common.none')}</li>
            ) : null}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-4 text-lg font-black">{t('requests.eventTimeline')}</div>
          <ul className="space-y-3 text-sm">
            {(request.timelineEvents || []).map((e) => (
              <li key={e.id} className="flex gap-3 border-b border-(--border-soft) pb-3">
                <CalendarClock className="mt-0.5 shrink-0 text-(--accent)" size={16} />
                <div>
                  <div className="font-bold">{e.title}</div>
                  <div className="text-(--text-muted)">
                    {e.actorUser?.fullName || '—'} · {formatDate(e.createdAt)}
                  </div>
                  {e.body ? <div className="mt-1">{e.body}</div> : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="text-lg font-black">{t('requests.sectionAllocation')}</div>
            {showOpenAllocation ? (
              <Link to={`/allocation/${id}`}>
                <Button variant="secondary" className="!min-h-9 !px-3 !text-xs">
                  {t('allocation.openWorkspace')}
                </Button>
              </Link>
            ) : null}
          </div>
          {allocation?.status ? (
            <div className="mb-3 flex flex-wrap gap-2">
              <StatusBadge status={String(allocation.status)} />
              <span className="text-sm text-(--text-muted)">
                {t('allocation.readyForQueue')}:{' '}
                {allocation.readyForQueue ? t('common.yes') : t('common.no')}
              </span>
            </div>
          ) : null}
          {allocationSlots?.length ? (
            <ul className="space-y-2 text-sm">
              {allocationSlots.map((slot) => (
                <li key={String(slot.slotId)}>
                  #{String(slot.slotIndex)} · {String(slot.status)} ·{' '}
                  {(slot.vehicle as { plateNumber?: string } | null)?.plateNumber ||
                    '—'}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-(--text-muted)">
              {t('requests.waitingAllocation')}
            </p>
          )}
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionQueue')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow
              label={t('common.status')}
              value={String(request.placeholders?.queue?.status ?? '—')}
            />
            <DlRow
              label={t('requests.queueNumber')}
              value={String(request.placeholders?.queue?.queueNumber ?? '—')}
            />
            <DlRow
              label={t('requests.waitingPosition')}
              value={String(request.placeholders?.queue?.waitingPosition ?? '—')}
            />
            <DlRow
              label={t('requests.expectedCallTime')}
              value={t('requests.notAvailable')}
            />
          </dl>
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-(--info-soft) text-(--info)">
              <FileCheck2 size={20} />
            </div>
            <div className="text-lg font-black">{t('requests.permit')}</div>
          </div>
          <dl className="space-y-3 text-sm">
            <DlRow
              label={t('common.status')}
              value={
                request.permit?.status || request.placeholders?.permit?.status ? (
                  <StatusBadge
                    status={String(
                      request.permit?.status ??
                        request.placeholders?.permit?.status,
                    )}
                  />
                ) : (
                  '—'
                )
              }
            />
            <DlRow
              label={t('requests.permitNumber')}
              value={String(
                request.placeholders?.permit?.permitNumber ??
                  request.permit?.permitNumber ??
                  '—',
              )}
            />
            <DlRow
              label={t('requests.expiry')}
              value={
                request.permit?.expiryDate
                  ? formatDate(request.permit.expiryDate)
                  : '—'
              }
            />
            <DlRow
              label={t('requests.qrPlaceholder')}
              value={
                request.permit?.status === 'ACTIVATED' ||
                request.permit?.status === 'ISSUED'
                  ? t('permits.qrTitle')
                  : t('permits.qrUnavailable')
              }
            />
          </dl>
          {request.permit?.id ? (
            <div className="mt-4">
              <Link to={`/permits/${request.permit.id}`}>
                <Button variant="secondary">{t('permits.viewDetails')}</Button>
              </Link>
            </div>
          ) : null}
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionDocuments')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow
              label={t('requests.documentCount')}
              value={request.placeholders?.transportDocuments?.count ?? 0}
            />
          </dl>
          <ul className="mt-3 space-y-2 text-sm">
            {(request.placeholders?.transportDocuments?.items || []).map(
              (d, i) => (
                <li key={String(d.id ?? i)} className="flex items-center gap-2">
                  {d.id ? (
                    <Link
                      className="font-semibold text-(--accent) hover:underline"
                      to={`/documents/${String(d.id)}`}
                    >
                      {String(d.documentNumber)}
                    </Link>
                  ) : (
                    <span>{String(d.documentNumber)}</span>
                  )}
                  <StatusBadge status={String(d.status ?? 'PREPARED')} />
                  <span className="text-(--text-muted)">
                    · {formatDate(String(d.generatedDate))}
                  </span>
                </li>
              ),
            )}
            {!request.placeholders?.transportDocuments?.count ? (
              <li className="text-(--text-muted)">{t('requests.docsPlaceholder')}</li>
            ) : null}
          </ul>
        </Card>

        <Card>
          <div className="mb-4 text-lg font-black">{t('requests.sectionTracking')}</div>
          <dl className="space-y-3 text-sm">
            <DlRow
              label={t('requests.currentStage')}
              value={enumLabel(
                t,
                'statuses',
                String(request.placeholders?.tracking?.currentStage ?? request.status),
              )}
            />
            <DlRow
              label={t('requests.estimatedProgress')}
              value={`${request.placeholders?.tracking?.estimatedProgress ?? 0}%`}
            />
            <DlRow
              label={t('requests.tripTimeline')}
              value={String(
                request.placeholders?.tracking?.tripTimelinePlaceholder ?? '—',
              )}
            />
          </dl>
        </Card>

        {hasRole('ADMIN', 'SUPERVISOR') ? (
          <Card className="lg:col-span-2">
            <div className="mb-4 text-lg font-black">{t('requests.auditHistory')}</div>
            <ul className="space-y-2 text-sm">
              {(request.auditHistory || []).map((a) => (
                <li key={a.id} className="border-b border-(--border-soft) pb-2">
                  {enumLabel(t, 'auditActions', a.action)} · {a.user?.fullName} (
                  {enumLabel(t, 'roles', a.user?.role)}) · {formatDate(a.createdAt)}
                </li>
              ))}
              {!request.auditHistory?.length ? (
                <li className="text-(--text-muted)">{t('common.none')}</li>
              ) : null}
            </ul>
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={!!reasonDialog}
        title={
          reasonDialog === 'reject' ? t('requests.reject') : t('requests.return')
        }
        description={
          reasonDialog === 'reject'
            ? t('requests.rejectionReason')
            : t('requests.returnNote')
        }
        confirmLabel={t('common.confirm')}
        danger={reasonDialog === 'reject'}
        loading={actionMutation.isPending}
        onClose={() => {
          setReasonDialog(null);
          setReasonText('');
        }}
        onConfirm={() => {
          if (!reasonDialog) return;
          if (reasonDialog === 'reject' && !reasonText.trim()) {
            toast.error(t('common.reasonRequired'));
            return;
          }
          actionMutation.mutate(reasonDialog);
        }}
      >
        <Field label={t('common.reason')}>
          <Textarea
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            rows={3}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Hash,
  Truck,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { queueApi, requestsApi, vehiclesApi } from '@/services/endpoints';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';

type PendingOffer = {
  id: string;
  expiresAt?: string;
  vehicle?: { plateNumber: string } | null;
  driverUser?: { fullName: string } | null;
};

type Slot = {
  id: string;
  slotIndex: number;
  allocationSource: 'COMPANY' | 'INDIVIDUAL';
  status: string;
  vehicleId?: string | null;
  vehicle?: { plateNumber: string } | null;
  driverUser?: { fullName: string } | null;
  queueEntry?: { id: string; status: string; queueNumber: number } | null;
  transportDocument?: { documentNumber: string } | null;
  pendingOffer?: PendingOffer | null;
};

type OfferRow = {
  id: string;
  expiresAt: string;
  transportRequest: {
    id: string;
    requestNumber: string;
    caseNumber?: string;
    cargoName?: string;
  };
  vehicle: { plateNumber: string };
  slot: { slotIndex: number };
};

export function QueueBoardPage() {
  const { t } = useTranslation();
  const { requestId = '' } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [selectedRequestId, setSelectedRequestId] = useState(requestId);
  const [assignMap, setAssignMap] = useState<Record<string, string>>({});

  const isIndividualCarrier = hasRole('INDIVIDUAL_CARRIER');
  const canOpsSelect = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'LOGISTICS_OPERATOR',
  );

  const requests = useQuery({
    queryKey: ['transport-requests-for-queue'],
    queryFn: () => requestsApi.list({ page: 1, limit: 100 }),
    enabled: !requestId && canOpsSelect,
  });

  const availablePermits = useQuery({
    queryKey: ['available-permits'],
    queryFn: () => queueApi.availablePermits(),
    enabled: !requestId && isIndividualCarrier,
  });

  const myOffers = useQuery({
    queryKey: ['my-queue-offers'],
    queryFn: () => queueApi.myOffers(),
    enabled: isIndividualCarrier,
    refetchInterval: 15_000,
  });

  const activeId = requestId || selectedRequestId;

  const board = useQuery({
    queryKey: ['queue-board', activeId],
    queryFn: () => queueApi.board(activeId),
    enabled: !!activeId,
  });

  const vehicles = useQuery({
    queryKey: ['vehicles-for-assign'],
    queryFn: () => vehiclesApi.list({ page: 1, limit: 100 }),
    enabled: hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR'),
  });

  const slots = useMemo(
    () => ((board.data?.slots as Slot[]) || []),
    [board.data],
  );

  const invalidateBoard = () => {
    qc.invalidateQueries({ queryKey: ['queue-board', activeId] });
    qc.invalidateQueries({ queryKey: ['my-queue-offers'] });
    qc.invalidateQueries({ queryKey: ['available-permits'] });
  };

  const assignMutation = useMutation({
    mutationFn: ({ slotId, vehicleId }: { slotId: string; vehicleId: string }) =>
      queueApi.assignCompanyVehicle(slotId, vehicleId),
    onSuccess: () => {
      toast.success(t('queue.vehicleAssigned'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const acceptOfferMutation = useMutation({
    mutationFn: (offerId: string) => queueApi.acceptOffer(offerId),
    onSuccess: () => {
      toast.success(t('queue.offerAccepted'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const declineOfferMutation = useMutation({
    mutationFn: (offerId: string) => queueApi.declineOffer(offerId),
    onSuccess: () => {
      toast.success(t('queue.offerDeclined'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const skipOfferMutation = useMutation({
    mutationFn: (offerId: string) => queueApi.skipOffer(offerId),
    onSuccess: () => {
      toast.success(t('queue.offerSkipped'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const prelimMutation = useMutation({
    mutationFn: (queueEntryId: string) =>
      queueApi.preliminaryConfirm(queueEntryId),
    onSuccess: () => {
      toast.success(t('queue.preliminaryRecorded'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelPrelimMutation = useMutation({
    mutationFn: (queueEntryId: string) =>
      queueApi.cancelPreliminary(queueEntryId),
    onSuccess: () => {
      toast.success(t('queue.preliminaryCancelled'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const finalMutation = useMutation({
    mutationFn: (slotId: string) => queueApi.finalConfirm(slotId),
    onSuccess: () => {
      toast.success(t('queue.finalRecorded'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const readyMutation = useMutation({
    mutationFn: (slotId: string) => queueApi.readyForLoading(slotId),
    onSuccess: () => {
      toast.success(t('queue.readyRecorded'));
      invalidateBoard();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const offerRows = (myOffers.data as OfferRow[] | undefined) || [];

  if (!requestId && !selectedRequestId) {
    const selectionLoading = isIndividualCarrier
      ? availablePermits.isLoading
      : requests.isLoading;
    const selectionOptions = isIndividualCarrier
      ? ((availablePermits.data as Array<{
          id: string;
          requestNumber: string;
          status: string;
          openIndividualSlots?: number;
        }>) || [])
      : (
          (requests.data?.items as Array<{
            id: string;
            requestNumber: string;
            status: string;
          }>) || []
        ).filter((r) =>
          ['APPROVED', 'ASSIGNED', 'COMPLETED'].includes(r.status),
        );

    return (
      <div>
        <PageHeader
          title={t('queue.title')}
          description={t('queue.selectDescription')}
        />

        {isIndividualCarrier ? (
          <Card className="mb-5 space-y-3 p-5">
            <div className="font-bold">{t('queue.myOffers')}</div>
            {myOffers.isLoading ? <Skeleton className="h-20" /> : null}
            {!offerRows.length && !myOffers.isLoading ? (
              <p className="text-sm text-(--text-muted)">
                {t('queue.noOffers')}
              </p>
            ) : null}
            {offerRows.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-(--surface-muted) p-3"
              >
                <div>
                  <div className="font-bold">
                    {offer.transportRequest.requestNumber}
                  </div>
                  <div className="text-xs text-(--text-muted)" dir="ltr">
                    {offer.vehicle.plateNumber} · slot{' '}
                    {formatNumber(offer.slot.slotIndex)} ·{' '}
                    {t('queue.expires')}:{' '}
                    {new Date(offer.expiresAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={() => acceptOfferMutation.mutate(offer.id)}
                  >
                    {t('queue.acceptOffer')}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => declineOfferMutation.mutate(offer.id)}
                  >
                    {t('queue.declineOffer')}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      navigate(`/queue/${offer.transportRequest.id}`)
                    }
                  >
                    {t('common.view')}
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        ) : null}

        {selectionLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <Card className="max-w-2xl space-y-3 p-6">
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-(--accent-soft) text-(--accent)">
              <ClipboardList size={23} />
            </div>
            <Field label={t('queue.selectRequest')}>
              <Select
                value={selectedRequestId}
                onChange={(e) => {
                  setSelectedRequestId(e.target.value);
                  if (e.target.value) navigate(`/queue/${e.target.value}`);
                }}
              >
                <option value="">{t('queue.select')}</option>
                {selectionOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.requestNumber} ({enumLabel(t, 'statuses', r.status)}
                    {'openIndividualSlots' in r &&
                    typeof r.openIndividualSlots === 'number'
                      ? ` · ${formatNumber(r.openIndividualSlots)}`
                      : ''}
                    )
                  </option>
                ))}
              </Select>
            </Field>
          </Card>
        )}
      </div>
    );
  }

  if (board.isLoading) return <Skeleton className="h-64" />;
  if (board.isError) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => board.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }
  if (!board.data) return <EmptyState message={t('queue.boardNotFound')} />;

  const request = board.data as {
    id?: string;
    requestNumber: string;
    status: string;
    vehicleType: string;
    numberOfTrucks: number;
    readyForQueue?: boolean;
  };

  const readyForQueue = request.readyForQueue === true;
  const showCompanyAssign =
    readyForQueue &&
    hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const canCarrierAct = hasRole('INDIVIDUAL_CARRIER', 'ADMIN');
  const canOpsField = hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR');

  return (
    <div>
      <PageHeader
        title={`${t('queue.title')} · ${request.requestNumber}`}
        description={`${formatNumber(request.numberOfTrucks)} ${t('requests.trucks')} · ${enumLabel(t, 'vehicleTypes', request.vehicleType)} · ${enumLabel(t, 'statuses', request.status)}`}
      />

      {!readyForQueue ? (
        <Card className="mb-4 border-(--warning)/40 bg-(--warning)/10 p-4">
          <div className="font-bold text-(--warning)">
            {t('allocation.queueBlockedTitle')}
          </div>
          <p className="mt-1 text-sm text-(--text-muted)">
            {t('allocation.queueBlockedBody')}
          </p>
          {hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR') ? (
            <Link to={`/allocation/${activeId}`} className="mt-3 inline-block">
              <Button variant="secondary">{t('allocation.openWorkspace')}</Button>
            </Link>
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-2">
        {slots.map((slot) => (
          <Card key={slot.id} className="p-0">
            <div className="flex items-start justify-between gap-4 border-b border-(--border-soft) p-5">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-(--accent-soft) text-(--accent)">
                  <Hash size={19} />
                </div>
                <div>
                  <div className="text-xs font-bold text-(--text-muted)">
                    {t('queue.slot')}
                  </div>
                  <div className="text-xl font-black">
                    {formatNumber(slot.slotIndex)}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusBadge status={slot.status} />
                <Badge tone={slot.allocationSource === 'COMPANY' ? 'info' : 'warning'}>
                  {enumLabel(t, 'allocationSources', slot.allocationSource)}
                </Badge>
              </div>
            </div>

            <div className="grid gap-3 p-5 sm:grid-cols-3">
              <div className="rounded-xl bg-(--surface-muted) p-3">
                <Truck size={17} className="mb-2 text-(--accent)" />
                <div className="text-xs text-(--text-muted)">{t('queue.vehicle')}</div>
                <div className="mt-1 truncate text-sm font-bold" dir="ltr">
                  {slot.vehicle?.plateNumber ||
                    slot.pendingOffer?.vehicle?.plateNumber ||
                    t('common.none')}
                </div>
              </div>
              <div className="rounded-xl bg-(--surface-muted) p-3">
                <UserRound size={17} className="mb-2 text-(--info)" />
                <div className="text-xs text-(--text-muted)">{t('queue.driver')}</div>
                <div className="mt-1 truncate text-sm font-bold">
                  {slot.driverUser?.fullName ||
                    slot.pendingOffer?.driverUser?.fullName ||
                    t('common.none')}
                </div>
              </div>
              <div className="rounded-xl bg-(--surface-muted) p-3">
                <ClipboardList size={17} className="mb-2 text-(--success)" />
                <div className="text-xs text-(--text-muted)">{t('queue.document')}</div>
                <div className="mt-1 truncate text-sm font-bold" dir="ltr">
                  {slot.transportDocument?.documentNumber || t('common.none')}
                </div>
              </div>
            </div>

            {slot.pendingOffer?.expiresAt ? (
              <div className="px-5 pb-2 text-xs text-(--text-muted)" dir="ltr">
                {t('queue.offerPendingUntil')}:{' '}
                {new Date(slot.pendingOffer.expiresAt).toLocaleString()}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 border-t border-(--border-soft) px-5 py-4">
              {slot.allocationSource === 'COMPANY' &&
              slot.status === 'PENDING_ASSIGNMENT' &&
              !slot.vehicleId &&
              showCompanyAssign ? (
                <>
                  <Select
                    className="min-w-36"
                    value={assignMap[slot.id] || ''}
                    onChange={(e) =>
                      setAssignMap((m) => ({
                        ...m,
                        [slot.id]: e.target.value,
                      }))
                    }
                  >
                    <option value="">{t('queue.vehicle')}…</option>
                    {(
                      (vehicles.data?.items as Array<{
                        id: string;
                        plateNumber: string;
                      }>) || []
                    ).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plateNumber}
                      </option>
                    ))}
                  </Select>
                  <Button
                    onClick={() => {
                      const vehicleId = assignMap[slot.id];
                      if (!vehicleId) return toast.error(t('queue.selectVehicle'));
                      assignMutation.mutate({ slotId: slot.id, vehicleId });
                    }}
                  >
                    <Truck size={16} />
                    {t('queue.assign')}
                  </Button>
                </>
              ) : null}

              {slot.pendingOffer && canOpsField ? (
                <Button
                  variant="secondary"
                  onClick={() => skipOfferMutation.mutate(slot.pendingOffer!.id)}
                >
                  {t('queue.skipOffer')}
                </Button>
              ) : null}

              {slot.queueEntry &&
              slot.status === 'PENDING_ASSIGNMENT' &&
              canCarrierAct ? (
                <Button
                  onClick={() =>
                    prelimMutation.mutate(slot.queueEntry!.id)
                  }
                >
                  <CheckCircle2 size={16} />
                  {t('queue.preliminary')}
                </Button>
              ) : null}

              {slot.queueEntry &&
              slot.status === 'PRELIMINARY' &&
              canCarrierAct ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    cancelPrelimMutation.mutate(slot.queueEntry!.id)
                  }
                >
                  <XCircle size={16} />
                  {t('queue.cancelPreliminary')}
                </Button>
              ) : null}

              {slot.status === 'PRELIMINARY' && canOpsField ? (
                <Button onClick={() => finalMutation.mutate(slot.id)}>
                  <CheckCircle2 size={16} />
                  {t('queue.final')}
                </Button>
              ) : null}

              {(slot.status === 'DOCUMENT_ISSUED' ||
                slot.status === 'FINAL_CONFIRMED') &&
              canOpsField ? (
                <Button onClick={() => readyMutation.mutate(slot.id)}>
                  <CheckCircle2 size={16} />
                  {t('queue.readyForLoading')}
                </Button>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      {!requestId ? (
        <Card className="mt-6 max-w-xl">
          <Field label={t('queue.switchRequest')}>
            <Input
              placeholder={t('queue.pasteRequest')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const value = (e.target as HTMLInputElement).value.trim();
                  if (value) navigate(`/queue/${value}`);
                }
              }}
            />
          </Field>
        </Card>
      ) : null}
    </div>
  );
}

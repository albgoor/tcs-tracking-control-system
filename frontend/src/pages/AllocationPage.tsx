import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  LayoutDashboard,
  Truck,
  UserRound,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { allocationApi, requestsApi } from '@/services/endpoints';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';

type AllocLine = {
  id: string;
  lineIndex: number;
  status: string;
  vehicleId?: string | null;
  trailerId?: string | null;
  driverUserId?: string | null;
  notes?: string | null;
  capacityTons?: number | string | null;
  vehicle?: {
    id: string;
    plateNumber: string;
    vehicleType: string;
    supportsTrailer?: boolean;
  } | null;
  trailer?: { id: string; trailerNumber: string; bodyType: string } | null;
  driverUser?: {
    id: string;
    fullName: string;
    licenseNumber?: string | null;
  } | null;
};

type Workspace = {
  case: {
    id: string;
    caseNumber: string;
    requestNumber: string;
    status: string;
    allocationStatus: string;
    readyForQueue: boolean;
    cargoName: string;
    weightTons: number;
    vehicleType: string;
    numberOfTrucks: number;
    companyName: string;
    pickupLocation: string;
    destination: string;
  };
  lines: AllocLine[];
  capacity: {
    companyShareTons: number;
    allocatedCapacityTons: number;
    remainingTons: number;
    covered: boolean;
  };
  warnings: string[];
  timeline: Array<{
    id: string;
    title: string;
    body?: string | null;
    createdAt: string;
    actorUser?: { fullName: string } | null;
  }>;
};

type Recs = {
  vehicles: Array<{
    id: string;
    plateNumber: string;
    vehicleType: string;
    maxCargoWeightTons?: number | null;
    capacityTons?: number | null;
    supportsTrailer?: boolean;
    attachedTrailerId?: string | null;
    warnings?: string[];
  }>;
  trailers: Array<{
    id: string;
    trailerNumber: string;
    trailerType: string;
    bodyType: string;
    attachedVehicleId?: string | null;
  }>;
  drivers: Array<{
    id: string;
    fullName: string;
    licenseNumber?: string | null;
  }>;
};

export function AllocationPage() {
  const { t } = useTranslation();
  const { requestId = '' } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const canAllocate = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'LOGISTICS_OPERATOR',
    'TRANSPORT_COMPANY',
  );

  const cases = useQuery({
    queryKey: ['allocation-case-picker'],
    queryFn: () => requestsApi.list({ page: 1, limit: 100 }),
    enabled: !requestId && canAllocate,
  });

  const workspace = useQuery({
    queryKey: ['allocation-workspace', requestId],
    queryFn: () => allocationApi.workspace(requestId) as Promise<Workspace>,
    enabled: !!requestId && canAllocate,
  });

  const recommendations = useQuery({
    queryKey: ['allocation-recs', requestId],
    queryFn: () => allocationApi.recommendations(requestId) as Promise<Recs>,
    enabled: !!requestId && canAllocate,
  });

  const [drafts, setDrafts] = useState<
    Record<string, { vehicleId: string; trailerId: string; driverUserId: string }>
  >({});

  const draftFor = (line: AllocLine) =>
    drafts[line.id] ?? {
      vehicleId: line.vehicleId || '',
      trailerId: line.trailerId || '',
      driverUserId: line.driverUserId || '',
    };

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['allocation-workspace', requestId] });
    qc.invalidateQueries({ queryKey: ['allocation-recs', requestId] });
  };

  const saveMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: Record<string, unknown>;
    }) => allocationApi.updateLine(id, body),
    onSuccess: () => {
      toast.success(t('allocation.lineSaved'));
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const confirmPlanMutation = useMutation({
    mutationFn: () => allocationApi.confirmPlan(requestId),
    onSuccess: () => {
      toast.success(t('allocation.planConfirmed'));
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelPlanMutation = useMutation({
    mutationFn: () => allocationApi.cancelPlan(requestId),
    onSuccess: () => {
      toast.success(t('allocation.planCancelled'));
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const approvedCases = useMemo(() => {
    const items = (cases.data?.items || []) as Array<Record<string, unknown>>;
    return items.filter((c) =>
      ['APPROVED', 'ASSIGNED'].includes(String(c.status)),
    );
  }, [cases.data]);

  if (!canAllocate) {
    return <EmptyState message={t('allocation.accessDenied')} />;
  }

  if (!requestId) {
    return (
      <div>
        <PageHeader
          title={t('allocation.title')}
          description={t('allocation.pickerDescription')}
          actions={
            <Link to="/allocation/dashboard">
              <Button variant="secondary">
                <LayoutDashboard size={16} />
                {t('allocation.dashboard')}
              </Button>
            </Link>
          }
        />
        {cases.isLoading ? (
          <Skeleton className="h-48" />
        ) : approvedCases.length === 0 ? (
          <EmptyState message={t('allocation.noCases')} />
        ) : (
          <div className="grid gap-3">
            {approvedCases.map((c) => (
              <Card
                key={String(c.id)}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <div className="font-bold">
                    {String(c.caseNumber || c.requestNumber)}
                  </div>
                  <div className="text-sm text-(--text-muted)">
                    {String((c.company as { name?: string } | undefined)?.name || '')}{' '}
                    · {String(c.cargoName)} ·{' '}
                    <StatusBadge status={String(c.status)} />
                  </div>
                </div>
                <Button onClick={() => navigate(`/allocation/${c.id}`)}>
                  {t('allocation.openWorkspace')}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (workspace.isLoading) {
    return <Skeleton className="h-64" />;
  }
  if (workspace.isError || !workspace.data) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => workspace.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }

  const data = workspace.data;
  const recs = recommendations.data;
  const locked =
    data.case.allocationStatus === 'CONFIRMED' ||
    data.case.allocationStatus === 'COMPLETED';
  const canConfirm =
    data.case.allocationStatus === 'FULLY_ALLOCATED' ||
    (data.lines.length > 0 &&
      data.lines.every((l) => l.vehicleId && l.driverUserId));

  const capacityPct = Math.min(
    100,
    data.capacity.companyShareTons > 0
      ? (data.capacity.allocatedCapacityTons /
          data.capacity.companyShareTons) *
          100
      : 0,
  );

  return (
    <div>
      <PageHeader
        title={`${t('allocation.workspace')} · ${data.case.caseNumber}`}
        description={`${data.case.companyName} · ${data.case.cargoName} · ${formatNumber(data.case.weightTons)} ${t('common.tons')}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/allocation">
              <Button variant="ghost">{t('allocation.back')}</Button>
            </Link>
            <Link to={`/transport-requests/${data.case.id}`}>
              <Button variant="secondary">{t('allocation.openCase')}</Button>
            </Link>
            <Link to={`/queue/${data.case.id}`}>
              <Button variant="secondary">{t('requests.openQueue')}</Button>
            </Link>
            {!locked ? (
              <>
                <Button
                  disabled={!canConfirm || confirmPlanMutation.isPending}
                  onClick={() => confirmPlanMutation.mutate()}
                >
                  <CheckCircle2 size={16} />
                  {t('allocation.confirmPlan')}
                </Button>
                <Button
                  variant="danger"
                  disabled={cancelPlanMutation.isPending}
                  onClick={() => cancelPlanMutation.mutate()}
                >
                  {t('allocation.cancelPlan')}
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs font-bold uppercase text-(--text-subtle)">
            {t('allocation.caseStatus')}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge status={data.case.status} />
            <StatusBadge status={data.case.allocationStatus} />
          </div>
          <div className="mt-3 text-sm text-(--text-muted)">
            {data.case.pickupLocation}{' '}
            <ArrowLeftRight
              className="mx-1 inline align-middle text-(--text-subtle)"
              size={14}
              aria-hidden="true"
            />{' '}
            {data.case.destination}
          </div>
          <div className="mt-2 text-sm">
            {t('allocation.readyForQueue')}:{' '}
            {data.case.readyForQueue ? t('common.yes') : t('common.no')}
          </div>
        </Card>
        <Card className="p-4 md:col-span-2">
          <div className="text-xs font-bold uppercase text-(--text-subtle)">
            {t('allocation.capacity')}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-sm">
            <span>
              {t('allocation.companyShare')}:{' '}
              <strong>
                {formatNumber(data.capacity.companyShareTons)} {t('common.tons')}
              </strong>
            </span>
            <span>
              {t('allocation.allocated')}:{' '}
              <strong>
                {formatNumber(data.capacity.allocatedCapacityTons)}{' '}
                {t('common.tons')}
              </strong>
            </span>
            <span>
              {t('allocation.remaining')}:{' '}
              <strong>
                {formatNumber(data.capacity.remainingTons)} {t('common.tons')}
              </strong>
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-(--surface-muted)">
            <div
              className="h-full rounded-full bg-(--accent) transition-all"
              style={{ width: `${capacityPct}%` }}
            />
          </div>
          {data.warnings.length ? (
            <ul className="mt-3 space-y-1 text-sm text-(--warning)">
              {data.warnings.map((w) => (
                <li key={w} className="flex gap-2">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {w}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {data.lines.map((line) => {
            const draft = draftFor(line);
            return (
              <Card key={line.id} className="p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <Truck size={18} />
                    {t('allocation.line')} {line.lineIndex}
                  </div>
                  <StatusBadge status={line.status} />
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <Field label={t('allocation.vehicle')}>
                    <Select
                      disabled={locked}
                      value={draft.vehicleId}
                      onChange={(e) =>
                        setDrafts((d) => ({
                          ...d,
                          [line.id]: { ...draft, vehicleId: e.target.value },
                        }))
                      }
                    >
                      <option value="">{t('common.none')}</option>
                      {(recs?.vehicles || []).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber} ·{' '}
                          {enumLabel(t, 'vehicleTypes', v.vehicleType)}
                        </option>
                      ))}
                      {line.vehicle &&
                      !(recs?.vehicles || []).some(
                        (v) => v.id === line.vehicleId,
                      ) ? (
                        <option value={line.vehicle.id}>
                          {line.vehicle.plateNumber}
                        </option>
                      ) : null}
                    </Select>
                  </Field>
                  <Field label={t('allocation.trailer')}>
                    <Select
                      disabled={locked}
                      value={draft.trailerId}
                      onChange={(e) =>
                        setDrafts((d) => ({
                          ...d,
                          [line.id]: { ...draft, trailerId: e.target.value },
                        }))
                      }
                    >
                      <option value="">{t('common.none')}</option>
                      {(recs?.trailers || []).map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.trailerNumber} ·{' '}
                          {enumLabel(t, 'trailerBodyTypes', tr.bodyType)}
                        </option>
                      ))}
                      {line.trailer &&
                      !(recs?.trailers || []).some(
                        (tr) => tr.id === line.trailerId,
                      ) ? (
                        <option value={line.trailer.id}>
                          {line.trailer.trailerNumber}
                        </option>
                      ) : null}
                    </Select>
                  </Field>
                  <Field label={t('allocation.driver')}>
                    <Select
                      disabled={locked}
                      value={draft.driverUserId}
                      onChange={(e) =>
                        setDrafts((d) => ({
                          ...d,
                          [line.id]: {
                            ...draft,
                            driverUserId: e.target.value,
                          },
                        }))
                      }
                    >
                      <option value="">{t('common.none')}</option>
                      {(recs?.drivers || []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.fullName}
                          {d.licenseNumber ? ` · ${d.licenseNumber}` : ''}
                        </option>
                      ))}
                      {line.driverUser &&
                      !(recs?.drivers || []).some(
                        (d) => d.id === line.driverUserId,
                      ) ? (
                        <option value={line.driverUser.id}>
                          {line.driverUser.fullName}
                        </option>
                      ) : null}
                    </Select>
                  </Field>
                </div>
                {!locked ? (
                  <div className="mt-3">
                    <Button
                      disabled={saveMutation.isPending}
                      onClick={() =>
                        saveMutation.mutate({
                          id: line.id,
                          body: {
                            vehicleId: draft.vehicleId || null,
                            trailerId: draft.trailerId || null,
                            driverUserId: draft.driverUserId || null,
                          },
                        })
                      }
                    >
                      <UserRound size={16} />
                      {t('allocation.saveLine')}
                    </Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
          {!data.lines.length ? (
            <EmptyState message={t('allocation.noLines')} />
          ) : null}
        </div>

        <Card className="p-4">
          <div className="mb-3 text-lg font-black">
            {t('allocation.timeline')}
          </div>
          <ul className="space-y-3 text-sm">
            {(data.timeline || []).map((e) => (
              <li
                key={e.id}
                className="border-b border-(--border-soft) pb-2"
              >
                <div className="font-bold">{e.title}</div>
                <div className="text-(--text-muted)">
                  {e.actorUser?.fullName || '—'}
                </div>
                {e.body ? <div className="mt-1">{e.body}</div> : null}
              </li>
            ))}
            {!data.timeline?.length ? (
              <li className="text-(--text-muted)">{t('common.noData')}</li>
            ) : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}

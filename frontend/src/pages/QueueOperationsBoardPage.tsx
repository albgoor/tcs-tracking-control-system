import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { cargoCategoriesApi, companiesApi, queueApi } from '@/services/endpoints';
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '@/components/ui';
import { ConfirmDialog, useOverlaySearchParams } from '@/components/overlays';
import { usePollingQuery } from '@/components/queue/usePollingQuery';
import { OpsKpiStrip } from '@/components/queue/OpsKpiStrip';
import { OpsFilterBar, type OpsFilters } from '@/components/queue/OpsFilterBar';
import { OpsVehicleTypeTabs } from '@/components/queue/OpsVehicleTypeTabs';
import { OpsLiveTable } from '@/components/queue/OpsLiveTable';
import { OpsRowDrawer } from '@/components/queue/OpsRowDrawer';
import { useAuth } from '@/contexts/useAuth';
import type { OpsDashboardCards, OpsRow } from '@/components/queue/opsTypes';

const DEFAULT_FILTERS: OpsFilters = {
  q: '',
  status: '',
  permitStatus: '',
  documentStatus: '',
  loadingLocation: '',
  companyId: '',
  cargoCategoryId: '',
};

const PAGE_SIZE = 25;

type PendingAction =
  | { type: 'skip'; offerId: string }
  | { type: 'cancel'; queueEntryId: string }
  | null;

const navLinkClass =
  'inline-flex min-h-11 items-center rounded-xl border border-(--border) bg-(--surface) px-4 text-[13px] font-bold transition hover:-translate-y-0.5 hover:border-(--accent) hover:text-(--accent)';

export function QueueOperationsBoardPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const overlay = useOverlaySearchParams();

  const [filters, setFilters] = useState<OpsFilters>(DEFAULT_FILTERS);
  const [vehicleType, setVehicleType] = useState('');
  const [page, setPage] = useState(1);
  const [pollSeconds, setPollSeconds] = useState(15);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const canAccess = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'LOGISTICS_OPERATOR',
    'TRANSPORT_COMPANY',
    'INDIVIDUAL_CARRIER',
  );
  const canOps = hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const canMutate = canOps;
  const canSupervisor = hasRole('ADMIN', 'SUPERVISOR');

  const setFilter = <K extends keyof OpsFilters>(key: K, value: OpsFilters[K]) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const changeVehicleType = (value: string) => {
    setPage(1);
    setVehicleType(value);
  };

  const companiesQuery = useQuery({
    queryKey: ['companies-options'],
    queryFn: () => companiesApi.list({ page: 1, limit: 100 }),
    enabled: canAccess && canOps,
  });

  const cargoCategoriesQuery = useQuery({
    queryKey: ['cargo-categories'],
    queryFn: () => cargoCategoriesApi.list(),
    enabled: canAccess,
  });

  const dashboardQuery = usePollingQuery({
    queryKey: ['queue-ops-dashboard-strip'],
    queryFn: () => queueApi.operationsDashboard(),
    enabled: canAccess,
    pollSeconds: 30,
  });

  const boardQuery = usePollingQuery({
    queryKey: ['queue-ops-board', filters, vehicleType, page],
    queryFn: () =>
      queueApi.operationsBoard({
        q: filters.q || undefined,
        status: filters.status || undefined,
        permitStatus: filters.permitStatus || undefined,
        documentStatus: filters.documentStatus || undefined,
        loadingLocation: filters.loadingLocation || undefined,
        companyId: filters.companyId || undefined,
        cargoCategoryId: filters.cargoCategoryId || undefined,
        vehicleType: vehicleType || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: canAccess,
    pollSeconds,
  });

  useEffect(() => {
    const next = boardQuery.data?.pollSeconds as number | undefined;
    if (typeof next === 'number' && next > 0 && next !== pollSeconds) {
      setPollSeconds(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sync from server value
  }, [boardQuery.data?.pollSeconds]);

  const rows = useMemo(
    () => ((boardQuery.data?.rows as OpsRow[] | undefined) ?? []),
    [boardQuery.data],
  );
  const total = Number(boardQuery.data?.total ?? 0);
  const totalPages = Number(boardQuery.data?.totalPages ?? Math.max(1, Math.ceil(total / PAGE_SIZE)));

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['queue-ops-board'] });
    void qc.invalidateQueries({ queryKey: ['queue-ops-dashboard-strip'] });
    void qc.invalidateQueries({ queryKey: ['queue-ops-row-detail'] });
    void qc.invalidateQueries({ queryKey: ['queue-ops-row-timeline'] });
    void qc.invalidateQueries({ queryKey: ['queue-ops-row-audit'] });
  };

  const skipMutation = useMutation({
    mutationFn: (offerId: string) => queueApi.skipOffer(offerId),
    onSuccess: () => {
      toast.success(t('queue.offerSkipped'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const cancelMutation = useMutation({
    mutationFn: (queueEntryId: string) => queueApi.cancelEntry(queueEntryId),
    onSuccess: () => {
      toast.success(t('queue.preliminaryCancelled'));
      overlay.close();
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const callNextMutation = useMutation({
    mutationFn: (vars: { transportRequestId: string; slotId?: string }) =>
      queueApi.callNext(vars.transportRequestId, vars.slotId),
    onSuccess: () => {
      toast.success(t('queueOps.callNextDone'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const finalMutation = useMutation({
    mutationFn: (slotId: string) => queueApi.finalConfirm(slotId),
    onSuccess: () => {
      toast.success(t('queue.finalRecorded'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const readyMutation = useMutation({
    mutationFn: (slotId: string) => queueApi.readyForLoading(slotId),
    onSuccess: () => {
      toast.success(t('queue.readyRecorded'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const suspendMutation = useMutation({
    mutationFn: (transportRequestId: string) => queueApi.suspendRequest(transportRequestId),
    onSuccess: () => {
      toast.success(t('queueOps.suspended'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const resumeMutation = useMutation({
    mutationFn: (transportRequestId: string) => queueApi.resumeRequest(transportRequestId),
    onSuccess: () => {
      toast.success(t('queueOps.resumed'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  const reopenMutation = useMutation({
    mutationFn: (queueEntryId: string) => queueApi.reopenEntry(queueEntryId),
    onSuccess: () => {
      toast.success(t('queueOps.reopened'));
      invalidate();
    },
    onError: () => toast.error(t('common.loadError')),
  });

  if (!canAccess) {
    return <EmptyState message={t('queueOps.accessDenied')} />;
  }

  const cards = (dashboardQuery.data?.cards ?? {}) as OpsDashboardCards;

  return (
    <div>
      <PageHeader
        title={t('queueOps.opsCenterTitle')}
        description={t('queueOps.opsCenterDescription')}
        actions={
          canOps ? (
            <div className="flex flex-wrap gap-2">
              <Link to="/queue/operations/dashboard" className={navLinkClass}>
                {t('queueOps.dashboard')}
              </Link>
              <Link to="/queue/operations/archive" className={navLinkClass}>
                {t('queueOps.archive')}
              </Link>
              <Link to="/queue/operations/statistics" className={navLinkClass}>
                {t('queueOps.statistics')}
              </Link>
            </div>
          ) : null
        }
      />

      <OpsKpiStrip cards={cards} loading={dashboardQuery.isLoading} />

      <OpsFilterBar
        filters={filters}
        onChange={setFilter}
        onRefresh={() => void boardQuery.refresh()}
        lastUpdated={boardQuery.lastUpdated}
        refreshing={boardQuery.isFetching}
        showCompanyFilter={canOps}
        companies={
          (companiesQuery.data?.items as Array<{ id: string; name: string }> | undefined) ?? []
        }
        cargoCategories={cargoCategoriesQuery.data ?? []}
      />

      <OpsVehicleTypeTabs value={vehicleType} onChange={changeVehicleType} />

      {boardQuery.isLoading ? <Skeleton className="h-64 w-full" /> : null}
      {boardQuery.isError ? <ErrorState message={t('common.loadError')} /> : null}
      {!boardQuery.isLoading && !rows.length ? (
        <EmptyState message={t('queueOps.boardEmpty')} />
      ) : null}

      {rows.length ? (
        <>
          <OpsLiveTable
            rows={rows}
            onRowClick={(row) => overlay.openView(row.id)}
            canMutate={canMutate}
            onCallNext={(row) =>
              row.transportRequestId &&
              callNextMutation.mutate({
                transportRequestId: row.transportRequestId,
                slotId: row.slotId ?? undefined,
              })
            }
            onSkip={(row) =>
              row.offerId && setPendingAction({ type: 'skip', offerId: row.offerId })
            }
            onFinalConfirm={(row) => row.slotId && finalMutation.mutate(row.slotId)}
            onReady={(row) => row.slotId && readyMutation.mutate(row.slotId)}
            onCancel={(row) =>
              row.queueEntryId &&
              setPendingAction({ type: 'cancel', queueEntryId: row.queueEntryId })
            }
          />

          <div className="mt-4 flex items-center justify-between">
            <Button
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {t('common.previous')}
            </Button>
            <span className="text-sm text-(--text-muted)">
              {page} / {totalPages} · {total}
            </span>
            <Button
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t('common.next')}
            </Button>
          </div>
        </>
      ) : null}

      <OpsRowDrawer
        open={overlay.mode === 'view' && !!overlay.id}
        rowKey={overlay.id}
        activeTab={overlay.tab}
        onTabChange={overlay.setTab}
        onClose={overlay.close}
        canMutate={canMutate}
        canSupervisor={canSupervisor}
        onCallNext={(d) => {
          const transportRequestId = d.transportRequestId as string | undefined;
          if (transportRequestId) {
            callNextMutation.mutate({
              transportRequestId,
              slotId: d.slotId as string | undefined,
            });
          }
        }}
        onSkip={(d) => {
          const offerId = d.offerId as string | undefined;
          if (offerId) setPendingAction({ type: 'skip', offerId });
        }}
        onFinalConfirm={(d) => {
          const slotId = d.slotId as string | undefined;
          if (slotId) finalMutation.mutate(slotId);
        }}
        onReady={(d) => {
          const slotId = d.slotId as string | undefined;
          if (slotId) readyMutation.mutate(slotId);
        }}
        onCancel={(d) => {
          const queueEntryId = d.queueEntryId as string | undefined;
          if (queueEntryId) setPendingAction({ type: 'cancel', queueEntryId });
        }}
        onSuspend={(d) => {
          const transportRequestId = d.transportRequestId as string | undefined;
          if (transportRequestId) suspendMutation.mutate(transportRequestId);
        }}
        onResume={(d) => {
          const transportRequestId = d.transportRequestId as string | undefined;
          if (transportRequestId) resumeMutation.mutate(transportRequestId);
        }}
        onReopen={(d) => {
          const queueEntryId = d.queueEntryId as string | undefined;
          if (queueEntryId) reopenMutation.mutate(queueEntryId);
        }}
      />

      <ConfirmDialog
        open={pendingAction?.type === 'skip'}
        title={t('queue.skipOffer')}
        description={t('queueOps.confirmSkipOffer')}
        danger
        loading={skipMutation.isPending}
        onClose={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction?.type === 'skip') skipMutation.mutate(pendingAction.offerId);
          setPendingAction(null);
        }}
      />

      <ConfirmDialog
        open={pendingAction?.type === 'cancel'}
        title={t('queue.cancelPreliminary')}
        description={t('queueOps.confirmCancelPreliminary')}
        danger
        loading={cancelMutation.isPending}
        onClose={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction?.type === 'cancel') cancelMutation.mutate(pendingAction.queueEntryId);
          setPendingAction(null);
        }}
      />
    </div>
  );
}

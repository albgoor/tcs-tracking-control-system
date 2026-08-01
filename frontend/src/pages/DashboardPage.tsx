import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  ClipboardCheck,
  Clock3,
  Radio,
  RefreshCw,
  Route,
  TicketCheck,
  Truck,
  UsersRound,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dashboardApi, requestsApi } from '@/services/endpoints';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  IconAvatar,
  Input,
  Skeleton,
  StatCard,
} from '@/components/ui';
import { useAuth } from '@/contexts/useAuth';
import { formatNumber } from '@/utils/format';

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const canStats = hasRole('ADMIN', 'SUPERVISOR', 'CONTROLLER');
  const canOps = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'CONTROLLER',
    'LOGISTICS_OPERATOR',
  );
  useEffect(() => {
    if (hasRole('TRANSPORT_COMPANY')) navigate('/company-workspace', { replace: true });
    else if (hasRole('DRIVER')) navigate('/driver-workspace', { replace: true });
    else if (hasRole('INDIVIDUAL_CARRIER')) navigate('/individual-workspace', { replace: true });
  }, [hasRole, navigate]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const {
    data,
    isLoading,
    isError,
    isFetching: isStatsFetching,
    dataUpdatedAt: statsUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => requestsApi.stats(),
    enabled: canStats,
  });
  const operationsQuery = useQuery({
    queryKey: ['dashboard-operations', from, to],
    queryFn: () => dashboardApi.operations({ from: from || undefined, to: to || undefined }),
    enabled: canOps,
  });
  const isRefreshing =
    operationsQuery.isFetching || (canStats && isStatsFetching);
  const hasDashboardError =
    operationsQuery.isError || (canStats && isError);
  const lastUpdatedAt = Math.max(
    operationsQuery.dataUpdatedAt,
    canStats ? statsUpdatedAt : 0,
  );
  const lastUpdated = lastUpdatedAt
    ? new Intl.DateTimeFormat(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(lastUpdatedAt)
    : t('dashboard.neverUpdated');

  const refreshDashboard = async () => {
    const refreshes: Array<Promise<unknown>> = [];
    if (canOps) refreshes.push(operationsQuery.refetch());
    if (canStats) refreshes.push(refetch());
    await Promise.all(refreshes);
  };

  const chartData = data
    ? [
        { name: t('dashboard.pendingStatus'), value: data.pendingRequests },
        { name: t('dashboard.approvedStatus'), value: data.approvedRequests },
        { name: t('dashboard.rejectedStatus'), value: data.rejectedRequests },
        { name: t('dashboard.activeStatus'), value: data.activeTrips },
        { name: t('dashboard.completedStatus'), value: data.completedTrips },
      ]
    : [];

  if (!canOps) {
    return (
      <div>
        <DashboardOperationsHeader
          title={t('dashboard.title')}
          subtitle={t('dashboard.welcomeDescription')}
          status="operational"
          lastUpdated={lastUpdated}
          refreshing={canStats && isLoading}
          onRefresh={() => void refreshDashboard()}
        />
      </div>
    );
  }

  return (
    <div>
      <DashboardOperationsHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.operationalSubtitle')}
        status={
          hasDashboardError
            ? 'degraded'
            : isRefreshing
              ? 'refreshing'
              : 'operational'
        }
        lastUpdated={lastUpdated}
        refreshing={isRefreshing}
        onRefresh={() => void refreshDashboard()}
      />
      {canStats && isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : canStats && (isError || !data) ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : canStats && data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:gap-5">
            <StatCard
              label={t('dashboard.companies')}
              context={t('dashboard.companiesContext')}
              value={formatNumber(data.totalCompanies)}
              icon={<Building2 size={23} />}
              tone="warning"
            />
            <StatCard
              label={t('dashboard.drivers')}
              context={t('dashboard.driversContext')}
              value={formatNumber(data.totalDrivers)}
              icon={<UsersRound size={23} />}
              tone="info"
            />
            <StatCard
              label={t('dashboard.vehicles')}
              context={t('dashboard.vehiclesContext')}
              value={formatNumber(data.totalVehicles)}
              icon={<Truck size={23} />}
              tone="success"
            />
            <StatCard
              label={t('dashboard.requests')}
              context={t('dashboard.requestsContext')}
              value={formatNumber(data.transportRequests)}
              icon={<ClipboardCheck size={23} />}
              tone="accent"
            />
            <StatCard
              label={t('dashboard.pending')}
              context={t('dashboard.pendingContext')}
              value={formatNumber(data.pendingRequests)}
              icon={<Clock3 size={23} />}
              tone="warning"
            />
            <StatCard
              label={t('dashboard.activeTrips')}
              context={t('dashboard.activeTripsContext')}
              value={formatNumber(data.activeTrips)}
              icon={<Route size={23} />}
              tone="danger"
            />
          </div>
          <Card className="mt-6 h-[24rem] p-5 sm:h-[27rem] sm:p-7">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-lg font-extrabold tracking-tight">
                  {t('dashboard.chartTitle')}
                </div>
                <div className="mt-1.5 text-sm font-medium text-(--text-muted)">
                  {t('dashboard.chartDescription')}
                </div>
              </div>
              <IconAvatar tone="warning" size="sm">
                <ClipboardCheck size={17} />
              </IconAvatar>
            </div>
            <div className="h-[78%]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barCategoryGap="34%">
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--border-soft)"
                    strokeDasharray="4 6"
                  />
                  <XAxis
                    dataKey="name"
                    stroke="var(--text-muted)"
                    tickLine={false}
                    axisLine={false}
                    reversed={i18n.language === 'ar'}
                    tick={{ fontSize: 11, fontWeight: 600 }}
                  />
                  <YAxis
                    stroke="var(--text-muted)"
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    orientation={i18n.language === 'ar' ? 'right' : 'left'}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--accent-soft)', radius: 10 }}
                    contentStyle={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 16,
                      boxShadow: 'var(--shadow-card)',
                    }}
                    labelStyle={{ color: 'var(--text)', fontWeight: 800 }}
                  />
                  <Bar
                    dataKey="value"
                    fill="var(--accent)"
                    radius={[10, 10, 3, 3]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      ) : null}

      {canOps ? (
        <section className="mt-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-black">{t('dashboardOps.title')}</h2>
              <p className="mt-1 text-sm text-(--text-muted)">{t('dashboardOps.description')}</p>
            </div>
            <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
              <Field label={t('dashboardOps.from')}>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label={t('dashboardOps.to')}>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </div>
          </div>
          {operationsQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-36" />)}
            </div>
          ) : operationsQuery.isError || !operationsQuery.data ? (
            <ErrorState message={t('common.loadError')} onRetry={() => operationsQuery.refetch()} retryLabel={t('common.retry')} />
          ) : (
            <OperationsSections data={operationsQuery.data} t={t} />
          )}
        </section>
      ) : null}
    </div>
  );
}

function DashboardOperationsHeader({
  title,
  subtitle,
  status,
  lastUpdated,
  refreshing,
  onRefresh,
}: {
  title: string;
  subtitle: string;
  status: 'operational' | 'refreshing' | 'degraded';
  lastUpdated: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const statusTone =
    status === 'degraded'
      ? 'danger'
      : status === 'refreshing'
        ? 'warning'
        : 'success';

  return (
    <Card className="relative mb-5 overflow-hidden p-4 sm:p-5">
      <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-(--accent) via-(--accent-strong) to-transparent" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <IconAvatar tone="accent" size="md" className="mt-0.5">
            <Radio size={19} />
          </IconAvatar>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-[-0.035em] sm:text-2xl">
              {title}
            </h1>
            <p className="mt-1 max-w-2xl text-sm font-medium leading-6 text-(--text-muted)">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Badge tone={statusTone}>
            <span
              className="h-1.5 w-1.5 rounded-full bg-current"
              aria-hidden="true"
            />
            {t(`dashboard.systemStatus.${status}`)}
          </Badge>
          <div className="text-xs font-medium text-(--text-muted)">
            <span className="font-bold">{t('dashboard.lastUpdated')}:</span>{' '}
            <time>{lastUpdated}</time>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="min-h-9 px-3 py-1.5"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'animate-spin' : undefined}
            />
            {t('dashboard.refresh')}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function OperationsSections({
  data,
  t,
}: {
  data: Record<string, unknown>;
  t: (key: string) => string;
}) {
  const sections: Array<{
    key: 'sectionA_cases' | 'sectionB_permits' | 'sectionC_documents' | 'sectionD_queue';
    title: string;
    icon: ReactNode;
  }> = [
    { key: 'sectionA_cases', title: t('dashboardOps.sections.cases'), icon: <ClipboardCheck size={20} /> },
    { key: 'sectionB_permits', title: t('dashboardOps.sections.permits'), icon: <TicketCheck size={20} /> },
    { key: 'sectionC_documents', title: t('dashboardOps.sections.documents'), icon: <Truck size={20} /> },
    { key: 'sectionD_queue', title: t('dashboardOps.sections.queue'), icon: <Route size={20} /> },
  ];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {sections.map(({ key, title, icon }) => {
        const values = data[key] as Record<string, unknown> | undefined;
        const live = values?.live as Record<string, unknown> | undefined;
        return (
          <Card key={key}>
            <div className="mb-4 flex items-center gap-2 text-lg font-black">
              <IconAvatar tone="accent" size="sm">{icon}</IconAvatar>
              {title}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.entries(values ?? {}).filter(([name]) => name !== 'live').map(([name, value]) => (
                <Metric key={name} label={t(`dashboardOps.metrics.${name}`)} value={value} />
              ))}
              {live ? Object.entries(live).map(([name, value]) => (
                <Metric key={name} label={t(`dashboardOps.live.${name}`)} value={value} />
              )) : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="rounded-xl bg-(--surface-muted) p-3">
      <div className="text-xs font-bold text-(--text-muted)">{label}</div>
      <div className="mt-1 text-2xl font-black">{formatNumber(typeof value === 'number' || typeof value === 'string' ? value : 0)}</div>
    </div>
  );
}

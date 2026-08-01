import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, QrCode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { permitsApi } from '@/services/endpoints';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDate } from '@/utils/format';
import { enumLabel } from '@/utils/enum-labels';
import { PermitQrPanel } from '@/components/permits/PermitQrPanel';

export const TERMINAL_PERMIT_STATUSES = [
  'USED',
  'EXPIRED',
  'REVOKED',
  'CANCELLED',
];

export type PermitValidation = {
  ok: boolean;
  failures: Array<{ code: string; message: string }>;
  checks: Array<{
    code: string;
    label: string;
    passed: boolean;
    message?: string;
  }>;
};

export type PermitDetail = {
  id: string;
  permitNumber: string;
  status: string;
  issueDate: string;
  expiryDate: string;
  generatedAt?: string | null;
  issuedAt?: string | null;
  activatedAt?: string | null;
  usedAt?: string | null;
  revokedAt?: string | null;
  revokeReason?: string | null;
  qrCodeData?: string | null;
  validation?: PermitValidation;
  transportRequest: {
    id: string;
    caseNumber: string;
    requestNumber: string;
    status: string;
    cargoName: string;
    loadingLocation: string;
    unloadingLocation: string;
    company: { id: string; name: string };
  };
  transportDocuments: Array<{
    id: string;
    documentNumber: string;
    driverName?: string | null;
    weightTons?: number | string | null;
    status?: string;
    vehicle?: { plateNumber: string; vehicleType: string } | null;
  }>;
};

export type PermitQrInfo = {
  available: boolean;
  official: boolean;
  status: string;
  qrCodeData?: string;
  message?: string;
};

export function usePermitPreview(id: string, enabled = true) {
  const detailQuery = useQuery({
    queryKey: ['permit', id],
    queryFn: () => permitsApi.get(id) as Promise<PermitDetail>,
    enabled: enabled && Boolean(id),
  });

  const qrQuery = useQuery({
    queryKey: ['permit-qr', id],
    queryFn: () => permitsApi.qr(id) as Promise<PermitQrInfo>,
    enabled: enabled && Boolean(id),
  });

  return { detailQuery, qrQuery };
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wide text-(--text-muted)">
        {label}
      </dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}

/** Shared preview body used by both the dashboard fullscreen preview and the /permits/:id thin host. */
export function PermitPreviewContent({ id }: { id: string }) {
  const { t } = useTranslation();
  const { detailQuery, qrQuery } = usePermitPreview(id);

  if (detailQuery.isLoading) {
    return <Skeleton className="h-64" />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorState
        message={t('common.loadError')}
        onRetry={() => detailQuery.refetch()}
        retryLabel={t('common.retry')}
      />
    );
  }

  const permit = detailQuery.data;
  const validation = permit.validation;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <StatusBadge status={permit.status} />
            <Link
              className="text-sm font-semibold text-(--accent) hover:underline"
              to={`/transport-requests/${permit.transportRequest.id}`}
            >
              {t('permits.openCase')}
            </Link>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail
              label={t('common.company')}
              value={permit.transportRequest.company.name}
            />
            <Detail
              label={t('permits.case')}
              value={permit.transportRequest.caseNumber}
            />
            <Detail
              label={t('permits.issueDate')}
              value={formatDate(permit.issueDate)}
            />
            <Detail
              label={t('permits.expiry')}
              value={formatDate(permit.expiryDate)}
            />
            <Detail
              label={t('permits.generatedAt')}
              value={permit.generatedAt ? formatDate(permit.generatedAt) : '—'}
            />
            <Detail
              label={t('permits.activatedAt')}
              value={permit.activatedAt ? formatDate(permit.activatedAt) : '—'}
            />
            <Detail
              label={t('common.origin')}
              value={permit.transportRequest.loadingLocation}
            />
            <Detail
              label={t('common.destination')}
              value={permit.transportRequest.unloadingLocation}
            />
          </dl>

          {permit.revokeReason ? (
            <div className="mt-4 rounded-xl border border-(--danger)/30 bg-(--danger-soft) p-3 text-sm text-(--danger)">
              <div className="font-bold">{t('permits.revokeReason')}</div>
              <div>{permit.revokeReason}</div>
            </div>
          ) : null}
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2 text-sm font-black">
            <QrCode size={18} />
            {t('permits.qrTitle')}
          </div>
          <PermitQrPanel
            available={Boolean(qrQuery.data?.available)}
            official={Boolean(qrQuery.data?.official)}
            qrCodeData={qrQuery.data?.qrCodeData}
            message={qrQuery.data?.message}
          />
        </Card>
      </div>

      <Card>
        <div className="mb-3 text-lg font-black">
          {t('permits.validationChecklist')}
        </div>
        {!validation ? (
          <EmptyState message={t('common.noData')} />
        ) : (
          <ul className="space-y-2">
            {validation.checks.map((check) => (
              <li
                key={check.code}
                className="flex items-start gap-3 rounded-xl border border-(--border) px-3 py-2 text-sm"
              >
                {check.passed ? (
                  <CheckCircle2
                    className="mt-0.5 shrink-0 text-(--success)"
                    size={18}
                  />
                ) : (
                  <Circle
                    className="mt-0.5 shrink-0 text-(--warning)"
                    size={18}
                  />
                )}
                <div>
                  <div className="font-semibold">{check.label}</div>
                  {!check.passed && check.message ? (
                    <div className="text-(--text-muted)">{check.message}</div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="mb-3 text-lg font-black">{t('permits.documents')}</div>
        {permit.transportDocuments.length === 0 ? (
          <EmptyState message={t('permits.noDocuments')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-(--border) text-(--text-muted)">
                  <th className="px-3 py-2 text-start font-bold">
                    {t('permits.documentNumber')}
                  </th>
                  <th className="px-3 py-2 text-start font-bold">
                    {t('queue.vehicle')}
                  </th>
                  <th className="px-3 py-2 text-start font-bold">
                    {t('queue.driver')}
                  </th>
                  <th className="px-3 py-2 text-start font-bold">
                    {t('common.status')}
                  </th>
                  <th className="px-3 py-2 text-start font-bold">
                    {t('permits.weight')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {permit.transportDocuments.map((doc) => (
                  <tr key={doc.id} className="border-b border-(--border)/70">
                    <td className="px-3 py-2 font-semibold">
                      <Link
                        className="text-(--accent) hover:underline"
                        to={`/documents/${doc.id}`}
                      >
                        {doc.documentNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {doc.vehicle?.plateNumber ?? '—'}
                      {doc.vehicle?.vehicleType
                        ? ` · ${enumLabel(t, 'vehicleTypes', doc.vehicle.vehicleType)}`
                        : ''}
                    </td>
                    <td className="px-3 py-2">{doc.driverName ?? '—'}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={doc.status ?? 'PREPARED'} />
                    </td>
                    <td className="px-3 py-2">
                      {doc.weightTons != null ? String(doc.weightTons) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

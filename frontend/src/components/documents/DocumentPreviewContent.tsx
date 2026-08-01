import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QrCode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { documentsApi } from '@/services/endpoints';
import { Button, Card, EmptyState, ErrorState, Skeleton, Textarea } from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDate } from '@/utils/format';
import { enumLabel } from '@/utils/enum-labels';
import { DocumentQrPanel } from '@/components/documents/DocumentQrPanel';
import { useState } from 'react';

export const TERMINAL_DOCUMENT_STATUSES = [
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'VOID',
];

export const PRINTABLE_DOCUMENT_STATUSES = [
  'GENERATED',
  'PRINTED',
  'ISSUED',
  'IN_USE',
  'COMPLETED',
];

export type DocumentDetail = {
  id: string;
  documentNumber: string;
  status: string;
  official?: boolean;
  issuedAt: string;
  generatedAt?: string | null;
  printedAt?: string | null;
  officiallyIssuedAt?: string | null;
  printCount: number;
  origin: string;
  destination: string;
  cargoName: string;
  weightTons: string | number;
  driverName?: string | null;
  cancellationReason?: string | null;
  voidReason?: string | null;
  company?: { name: string } | null;
  vehicle?: { plateNumber: string; vehicleType: string } | null;
  trailer?: { trailerNumber: string } | null;
  driverUser?: { fullName: string } | null;
  permit?: { id: string; permitNumber: string; status: string } | null;
  transportRequest: {
    id: string;
    caseNumber: string;
    loadingLocation: string;
    unloadingLocation: string;
  };
  printLogs?: Array<{
    id: string;
    printType: string;
    printedAt: string;
    reason?: string | null;
    printedBy?: { fullName: string } | null;
  }>;
  timelineEvents?: Array<{
    id: string;
    eventType: string;
    title: string;
    body?: string | null;
    createdAt: string;
    actorUser?: { fullName: string } | null;
  }>;
};

export type DocumentQrInfo = {
  available: boolean;
  official: boolean;
  qrCodeData?: string;
  message?: string;
};

export function useDocumentPreview(id: string, enabled = true) {
  const detailQuery = useQuery({
    queryKey: ['document', id],
    queryFn: () => documentsApi.get(id) as Promise<DocumentDetail>,
    enabled: enabled && Boolean(id),
  });

  const qrQuery = useQuery({
    queryKey: ['document-qr', id],
    queryFn: () => documentsApi.qr(id) as Promise<DocumentQrInfo>,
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

/** Shared preview body used by both the dashboard fullscreen preview and the /documents/:id thin host. */
export function DocumentPreviewContent({
  id,
  canMutate,
}: {
  id: string;
  canMutate: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { detailQuery, qrQuery } = useDocumentPreview(id);
  const [reprintReason, setReprintReason] = useState('');

  const reprintMutation = useMutation({
    mutationFn: () =>
      documentsApi.reprint(id, {
        printType: 'DUPLICATE',
        reason: reprintReason.trim(),
      }),
    onSuccess: async () => {
      toast.success(t('documents.reprintSuccess'));
      setReprintReason('');
      qc.invalidateQueries({ queryKey: ['document', id] });
      qc.invalidateQueries({ queryKey: ['document-qr', id] });
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['documents-stats'] });
      const html = await documentsApi.printHtml(id);
      const win = window.open('', '_blank');
      if (win) {
        win.document.write(html);
        win.document.close();
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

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

  const doc = detailQuery.data;
  const canPrint = PRINTABLE_DOCUMENT_STATUSES.includes(doc.status);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <StatusBadge status={doc.status} />
            <Link
              className="text-sm font-semibold text-(--accent) hover:underline"
              to={`/transport-requests/${doc.transportRequest.id}`}
            >
              {t('documents.openCase')}
            </Link>
            {doc.permit?.id ? (
              <Link
                className="text-sm font-semibold text-(--accent) hover:underline"
                to={`/permits/${doc.permit.id}`}
              >
                {doc.permit.permitNumber}
              </Link>
            ) : null}
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label={t('common.company')} value={doc.company?.name ?? '—'} />
            <Detail
              label={t('queue.vehicle')}
              value={doc.vehicle?.plateNumber ?? '—'}
            />
            <Detail
              label={t('documents.trailer')}
              value={doc.trailer?.trailerNumber ?? '—'}
            />
            <Detail
              label={t('queue.driver')}
              value={doc.driverName ?? doc.driverUser?.fullName ?? '—'}
            />
            <Detail label={t('documents.cargo')} value={doc.cargoName} />
            <Detail label={t('documents.weight')} value={String(doc.weightTons)} />
            <Detail label={t('common.origin')} value={doc.origin} />
            <Detail label={t('common.destination')} value={doc.destination} />
            <Detail label={t('documents.issuedAt')} value={formatDate(doc.issuedAt)} />
            <Detail
              label={t('documents.printCount')}
              value={String(doc.printCount)}
            />
          </dl>
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2 text-sm font-black">
            <QrCode size={18} />
            {t('documents.qrTitle')}
          </div>
          <DocumentQrPanel
            available={Boolean(qrQuery.data?.available)}
            official={Boolean(qrQuery.data?.official)}
            qrCodeData={qrQuery.data?.qrCodeData}
            message={qrQuery.data?.message}
          />
        </Card>
      </div>

      <Card>
        <div className="mb-3 text-lg font-black">{t('documents.timeline')}</div>
        {!doc.timelineEvents?.length ? (
          <EmptyState message={t('common.noData')} />
        ) : (
          <ul className="space-y-2">
            {doc.timelineEvents.map((ev) => (
              <li
                key={ev.id}
                className="rounded-xl border border-(--border) px-3 py-2 text-sm"
              >
                <div className="font-semibold">{ev.title}</div>
                <div className="text-(--text-muted)">
                  {formatDate(ev.createdAt)}
                  {ev.actorUser ? ` · ${ev.actorUser.fullName}` : ''}
                </div>
                {ev.body ? <div className="mt-1">{ev.body}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="mb-3 text-lg font-black">{t('documents.printHistory')}</div>
        {!doc.printLogs?.length ? (
          <EmptyState message={t('documents.noPrints')} />
        ) : (
          <ul className="space-y-2 text-sm">
            {doc.printLogs.map((p) => (
              <li
                key={p.id}
                className="flex justify-between gap-3 border-b border-(--border)/70 py-2"
              >
                <span>
                  {enumLabel(t, 'documentPrintTypes', p.printType)} ·{' '}
                  {p.printedBy?.fullName ?? '—'}
                  {p.reason ? ` — ${p.reason}` : ''}
                </span>
                <span className="text-(--text-muted)">
                  {formatDate(p.printedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {canMutate && canPrint ? (
          <div className="mt-4 space-y-2">
            <Textarea
              value={reprintReason}
              onChange={(e) => setReprintReason(e.target.value)}
              placeholder={t('documents.reprintPlaceholder')}
              rows={2}
            />
            <Button
              variant="secondary"
              disabled={
                reprintReason.trim().length < 3 || reprintMutation.isPending
              }
              onClick={() => reprintMutation.mutate()}
            >
              {t('documents.reprint')}
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

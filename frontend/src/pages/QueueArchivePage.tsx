import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { queueApi } from '@/services/endpoints';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  SearchInput,
  Select,
  Skeleton,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import {
  AppDrawer,
  DetailRow,
  DetailSection,
  useOverlaySearchParams,
} from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { enumLabel } from '@/utils/enum-labels';

export function QueueArchivePage() {
  const { t } = useTranslation();
  const overlay = useOverlaySearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [plate, setPlate] = useState('');
  const [trailerPlate, setTrailerPlate] = useState('');
  const [cargo, setCargo] = useState('');
  const [caseNumber, setCaseNumber] = useState('');
  const [permitNumber, setPermitNumber] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [terminalDateFrom, setTerminalDateFrom] = useState('');
  const [terminalDateTo, setTerminalDateTo] = useState('');
  const [page, setPage] = useState(1);

  const archive = useQuery({
    queryKey: [
      'queue-ops-archive', q, status, plate, trailerPlate, cargo, caseNumber,
      permitNumber, documentNumber, dateFrom, dateTo, terminalDateFrom,
      terminalDateTo, page,
    ],
    queryFn: () =>
      queueApi.operationsArchive({
        q: q || undefined,
        status: status || undefined,
        plate: plate || undefined,
        trailerPlate: trailerPlate || undefined,
        cargo: cargo || undefined,
        caseNumber: caseNumber || undefined,
        permitNumber: permitNumber || undefined,
        documentNumber: documentNumber || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        terminalDateFrom: terminalDateFrom || undefined,
        terminalDateTo: terminalDateTo || undefined,
        page,
        pageSize: 25,
      }),
  });

  const items = (archive.data?.items as Array<Record<string, unknown>>) ?? [];
  const noResponse =
    (archive.data?.noResponse as Array<Record<string, unknown>>) ?? [];
  const total = Number(archive.data?.total ?? 0);
  const pageSize = 25;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const selected = useMemo(() => {
    if (overlay.mode !== 'view' || !overlay.id) return undefined;
    return (
      items.find((i) => String(i.id) === overlay.id) ??
      noResponse.find((i) => String(i.id) === overlay.id)
    );
  }, [items, noResponse, overlay.mode, overlay.id]);

  const downloadCsv = async () => {
    const token = localStorage.getItem('tcs_access_token');
    const url = queueApi.operationsArchiveCsvUrl({
      q: q || undefined,
      status: status || undefined,
      plate: plate || undefined,
      trailerPlate: trailerPlate || undefined,
      cargo: cargo || undefined,
      caseNumber: caseNumber || undefined,
      permitNumber: permitNumber || undefined,
      documentNumber: documentNumber || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      terminalDateFrom: terminalDateFrom || undefined,
      terminalDateTo: terminalDateTo || undefined,
    });
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'queue-archive.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <PageHeader
        title={t('queueOps.archiveTitle')}
        description={t('queueOps.archiveDescription')}
        actions={
          <Button variant="secondary" onClick={() => void downloadCsv()}>
            {t('queueOps.exportCsv')}
          </Button>
        }
      />

      <Card className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SearchInput
          value={q}
          onChange={(value) => {
            setPage(1);
            setQ(value);
          }}
          placeholder={t('queueOps.searchPlaceholder')}
          className="mb-0 max-w-none"
        />
        <Field label={t('common.status')}>
          <Select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
          >
            <option value="">{t('common.all')}</option>
            {['COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_RESPONSE'].map(
              (value) => (
                <option key={value} value={value}>
                  {enumLabel(t, 'statuses', value)}
                </option>
              ),
            )}
          </Select>
        </Field>
        <Field label={t('queueOps.filters.plate')}>
          <SearchInput value={plate} onChange={(value) => { setPage(1); setPlate(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.trailerPlate')}>
          <SearchInput value={trailerPlate} onChange={(value) => { setPage(1); setTrailerPlate(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.cargo')}>
          <SearchInput value={cargo} onChange={(value) => { setPage(1); setCargo(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.caseNumber')}>
          <SearchInput value={caseNumber} onChange={(value) => { setPage(1); setCaseNumber(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.permitNumber')}>
          <SearchInput value={permitNumber} onChange={(value) => { setPage(1); setPermitNumber(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.documentNumber')}>
          <SearchInput value={documentNumber} onChange={(value) => { setPage(1); setDocumentNumber(value); }} className="mb-0 max-w-none" />
        </Field>
        <Field label={t('queueOps.filters.dateFrom')}>
          <input className="h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium" type="date" value={dateFrom} onChange={(e) => { setPage(1); setDateFrom(e.target.value); }} />
        </Field>
        <Field label={t('queueOps.filters.dateTo')}>
          <input className="h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium" type="date" value={dateTo} onChange={(e) => { setPage(1); setDateTo(e.target.value); }} />
        </Field>
        <Field label={t('queueOps.filters.terminalDateFrom')}>
          <input className="h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium" type="date" value={terminalDateFrom} onChange={(e) => { setPage(1); setTerminalDateFrom(e.target.value); }} />
        </Field>
        <Field label={t('queueOps.filters.terminalDateTo')}>
          <input className="h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium" type="date" value={terminalDateTo} onChange={(e) => { setPage(1); setTerminalDateTo(e.target.value); }} />
        </Field>
      </Card>

      {archive.isLoading ? <Skeleton className="h-64 w-full" /> : null}
      {archive.isError ? <ErrorState message={t('common.loadError')} /> : null}

      {!archive.isLoading && !items.length && !noResponse.length ? (
        <EmptyState message={t('queueOps.archiveEmpty')} />
      ) : null}

      {items.length ? (
        <TableShell>
          <thead>
            <Tr>
              <Th>{t('queueOps.col.queueNumber')}</Th>
              <Th>{t('queueOps.col.plate')}</Th>
              <Th>{t('common.type')}</Th>
              <Th>{t('queue.driver')}</Th>
              <Th>{t('requests.requestNumber')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('requests.createdAt')}</Th>
            </Tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <Tr
                key={String(item.id)}
                className="cursor-pointer"
                onClick={() => overlay.openView(String(item.id))}
              >
                <Td>{String(item.queueNumber ?? '—')}</Td>
                <Td>{String(item.plateNumber ?? '—')}</Td>
                <Td>
                  {item.vehicleType
                    ? enumLabel(t, 'vehicleTypes', String(item.vehicleType))
                    : '—'}
                </Td>
                <Td>
                  {(item.driver as { fullName?: string } | null)?.fullName ??
                    '—'}
                </Td>
                <Td>
                  {(item.transportRequest as { requestNumber?: string })
                    ?.requestNumber ?? '—'}
                </Td>
                <Td>
                  <StatusBadge status={String(item.status)} />
                </Td>
                <Td>
                  <span dir="ltr">
                    {item.createdAt
                      ? new Date(String(item.createdAt)).toLocaleString()
                      : '—'}
                  </span>
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableShell>
      ) : null}

      {noResponse.length ? (
        <Card className="mt-4">
          <h2 className="mb-3 font-bold">{t('queueOps.noResponse')}</h2>
          <TableShell>
            <thead>
              <Tr>
                <Th>{t('queueOps.col.plate')}</Th>
                <Th>{t('queue.driver')}</Th>
                <Th>{t('common.status')}</Th>
                <Th>{t('requests.requestNumber')}</Th>
              </Tr>
            </thead>
            <tbody>
              {noResponse.map((item) => (
                <Tr
                  key={`nr-${String(item.id)}`}
                  className="cursor-pointer"
                  onClick={() => overlay.openView(String(item.id))}
                >
                  <Td>{String(item.plateNumber ?? '—')}</Td>
                  <Td>
                    {(item.driver as { fullName?: string } | null)?.fullName ??
                      '—'}
                  </Td>
                  <Td>
                    <StatusBadge status={String(item.status)} />
                  </Td>
                  <Td>
                    {(item.transportRequest as { requestNumber?: string })
                      ?.requestNumber ?? '—'}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </TableShell>
        </Card>
      ) : null}

      <div className="mt-4 flex items-center justify-between">
        <Button
          variant="secondary"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          {t('common.previous')}
        </Button>
        <span className="text-sm text-(--text-muted)">
          {page} / {pages}
        </span>
        <Button
          variant="secondary"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
        >
          {t('common.next')}
        </Button>
      </div>

      <AppDrawer
        open={!!selected}
        onClose={overlay.close}
        title={
          selected
            ? String(selected.plateNumber ?? selected.queueNumber ?? t('queueOps.details'))
            : t('queueOps.details')
        }
        description={
          (selected?.transportRequest as { requestNumber?: string } | undefined)
            ?.requestNumber
        }
        size="lg"
      >
        {selected ? (
          <DetailSection>
            <DetailRow
              label={t('queueOps.col.queueNumber')}
              value={String(selected.queueNumber ?? '—')}
            />
            <DetailRow
              label={t('queueOps.col.plate')}
              value={String(selected.plateNumber ?? '—')}
            />
            <DetailRow
              label={t('queueOps.filters.trailerPlate')}
              value={String(selected.trailerPlate ?? '—')}
            />
            <DetailRow
              label={t('common.type')}
              value={
                selected.vehicleType
                  ? enumLabel(t, 'vehicleTypes', String(selected.vehicleType))
                  : '—'
              }
            />
            <DetailRow
              label={t('queue.driver')}
              value={
                (selected.driver as { fullName?: string } | null)?.fullName ??
                '—'
              }
            />
            <DetailRow
              label={t('requests.requestNumber')}
              value={
                (selected.transportRequest as { requestNumber?: string })
                  ?.requestNumber ?? '—'
              }
            />
            <DetailRow
              label={t('queueOps.filters.caseNumber')}
              value={
                (selected.transportRequest as { caseNumber?: string })
                  ?.caseNumber ?? '—'
              }
            />
            <DetailRow
              label={t('common.status')}
              value={<StatusBadge status={String(selected.status)} />}
            />
            <DetailRow
              label={t('requests.createdAt')}
              value={
                selected.createdAt
                  ? new Date(String(selected.createdAt)).toLocaleString()
                  : '—'
              }
            />
          </DetailSection>
        ) : null}
      </AppDrawer>
    </div>
  );
}

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, TableShell, Td, Th, Tr } from '@/components/ui';
import { AppDrawer, DetailRow, DetailSection, useOverlaySearchParams } from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDate } from '@/utils/format';

type WorkspaceApi = Record<string, () => Promise<Record<string, unknown>>>;

export type WorkspaceTab = {
  key: string;
  label: string;
  apiKey: string;
};

function getItems(data?: Record<string, unknown>) {
  const candidates = [data?.items, data?.data, data?.rows, data?.history, data?.events];
  return (candidates.find(Array.isArray) as Array<Record<string, unknown>> | undefined) ?? [];
}

function formatValue(value: unknown) {
  if (value == null) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return '—';
  return String(value);
}

function labelize(key: string) {
  const spaced = key.replace(/([A-Z])/g, ' $1').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function rowLabel(item: Record<string, unknown>) {
  const candidate = [
    item.name,
    item.fullName,
    item.plateNumber,
    item.requestNumber,
    item.title,
    item.permitNumber,
    item.documentNumber,
  ].find((v) => typeof v === 'string' && v);
  return typeof candidate === 'string' ? candidate : undefined;
}

export function WorkspacePage({
  title,
  description,
  api,
  tabs,
  actions,
}: {
  title: string;
  description: string;
  api: WorkspaceApi;
  tabs: WorkspaceTab[];
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState(tabs[0].key);
  const active = tabs.find((tab) => tab.key === activeTab) ?? tabs[0];
  const overlay = useOverlaySearchParams();
  const query = useQuery({
    queryKey: ['workspace', title, active.apiKey],
    queryFn: api[active.apiKey],
  });

  const items = getItems(query.data);
  const summary = Object.entries(query.data ?? {}).filter(
    ([key, value]) => !['items', 'data', 'rows', 'history', 'events', 'meta'].includes(key) && typeof value !== 'object',
  );
  const columns = items.length
    ? Array.from(new Set(items.flatMap((item) => Object.keys(item)))).slice(0, 6)
    : [];
  const rowKeys = useMemo(
    () => items.map((item, index) => String(item.id ?? index)),
    [items],
  );
  const selectedIndex =
    overlay.mode === 'view' && overlay.id
      ? rowKeys.indexOf(overlay.id)
      : -1;
  const selected = selectedIndex >= 0 ? items[selectedIndex] : undefined;
  const detailFields = selected
    ? Object.keys(selected).filter((key) => key !== 'id')
    : [];

  return (
    <div>
      <PageHeader title={title} description={description} actions={actions} />
      <div className="mb-6 flex flex-wrap gap-2 border-b border-(--border-soft) pb-4">
        {tabs.map((tab) => (
          <Button
            key={tab.key}
            variant={activeTab === tab.key ? 'primary' : 'ghost'}
            className="min-h-9 px-3"
            onClick={() => {
              setActiveTab(tab.key);
              overlay.close();
            }}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {query.isLoading ? <Skeleton className="h-64" /> : null}
      {query.isError ? (
        <ErrorState message={t('common.loadError')} onRetry={() => query.refetch()} retryLabel={t('common.retry')} />
      ) : null}
      {!query.isLoading && !query.isError && active.key === tabs[0].key ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {summary.length ? summary.map(([key, value]) => (
            <Card key={key}>
              <div className="text-xs font-bold uppercase tracking-wide text-(--text-muted)">
                {key.replace(/([A-Z])/g, ' $1')}
              </div>
              <div className="mt-2 text-xl font-black">{formatValue(value)}</div>
            </Card>
          )) : <EmptyState message={t('common.noData')} />}
        </div>
      ) : null}
      {!query.isLoading && !query.isError && active.key !== tabs[0].key ? (
        items.length ? (
          <TableShell>
            <thead>
              <Tr>{columns.map((column) => <Th key={column}>{column.replace(/([A-Z])/g, ' $1')}</Th>)}</Tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <Tr
                  key={String(item.id ?? index)}
                  className="cursor-pointer"
                  onClick={() => overlay.openView(String(item.id ?? index))}
                >
                  {columns.map((column) => (
                    <Td key={column}>
                      {column.toLowerCase() === 'status' ? (
                        <StatusBadge status={String(item[column])} />
                      ) : column.toLowerCase().endsWith('at') || column.toLowerCase().includes('date') ? (
                        formatDate(String(item[column]))
                      ) : (
                        formatValue(item[column])
                      )}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </TableShell>
        ) : <EmptyState message={t('common.noData')} />
      ) : null}

      <AppDrawer
        open={!!selected}
        onClose={overlay.close}
        title={selected ? (rowLabel(selected) ?? active.label) : active.label}
        description={active.label}
        size="lg"
      >
        {selected ? (
          <DetailSection>
            {detailFields.map((key) => (
              <DetailRow
                key={key}
                label={labelize(key)}
                value={
                  key.toLowerCase() === 'status' ? (
                    <StatusBadge status={String(selected[key])} />
                  ) : key.toLowerCase().endsWith('at') ||
                    key.toLowerCase().includes('date') ? (
                    formatDate(String(selected[key]))
                  ) : (
                    formatValue(selected[key])
                  )
                }
              />
            ))}
          </DetailSection>
        ) : null}
      </AppDrawer>
    </div>
  );
}

export function WorkspaceLinkActions({
  caseLink,
  queueLink,
}: {
  caseLink?: boolean;
  queueLink?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {caseLink ? <Link to="/transport-requests"><Button>{t('workspace.createCase')}</Button></Link> : null}
      {queueLink ? <Link to="/queue"><Button variant="secondary">{t('workspace.openQueue')}</Button></Link> : null}
    </>
  );
}

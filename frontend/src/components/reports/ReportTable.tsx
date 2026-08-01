import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, TableShell, Td, Th, Tr } from '@/components/ui';
import type { ReportMeta } from '@/services/endpoints';
import { ReportEmptyState } from './ReportEmptyState';

export type ReportColumn<T> = {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  className?: string;
};

/** Resolves dotted paths (e.g. "company.name") against arbitrary report row shapes. */
export function resolvePath(row: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (acc, part) =>
        acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined,
      row,
    );
}

export function reportCell(row: unknown, path: string): ReactNode {
  const value = resolvePath(row, path);
  if (value == null || value === '') return '—';
  if (typeof value === 'object') return '—';
  return String(value);
}

export function ReportTable<T>({
  columns,
  rows,
  rowKey,
  meta,
  page,
  onPageChange,
  onRowClick,
  emptyMessage,
}: {
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  meta?: ReportMeta;
  page: number;
  onPageChange: (page: number) => void;
  onRowClick?: (row: T) => void;
  emptyMessage: string;
}) {
  const { t } = useTranslation();

  if (!rows.length) return <ReportEmptyState message={emptyMessage} />;

  return (
    <div>
      <TableShell>
        <thead>
          <Tr>
            {columns.map((column) => (
              <Th key={column.key} className={column.className}>
                {column.header}
              </Th>
            ))}
          </Tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <Td key={column.key} className={column.className}>
                  {column.render
                    ? column.render(row)
                    : reportCell(row, column.key)}
                </Td>
              ))}
            </Tr>
          ))}
        </tbody>
      </TableShell>

      {meta && meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="text-xs text-(--text-muted)">
            {t('common.pageOf', {
              page: meta.page,
              pages: meta.pages,
              defaultValue: `Page ${meta.page} of ${meta.pages}`,
            })}
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="min-h-9 px-3"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              {t('common.previous')}
            </Button>
            <Button
              variant="secondary"
              className="min-h-9 px-3"
              disabled={page >= meta.pages}
              onClick={() => onPageChange(page + 1)}
            >
              {t('common.next')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

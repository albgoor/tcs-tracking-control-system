import type { ReactNode } from 'react';
import { StatCard } from '@/components/ui';
import { formatNumber } from '@/utils/format';

export type ReportKpiValue = number | string | null | undefined;

function humanizeKey(key: string): string {
  return key
    .split('.')
    .map((part) =>
      part
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/^./, (c) => c.toUpperCase()),
    )
    .join(' • ');
}

function isRateKey(key: string): boolean {
  return /rate$|percentage$|pct$/i.test(key);
}

function defaultFormatValue(key: string, value: unknown): ReactNode {
  if (value == null || value === '') return '—';
  if (typeof value === 'number') {
    if (isRateKey(key)) return `${Math.round(value * 100)}%`;
    return formatNumber(value);
  }
  if (typeof value === 'string') return value;
  return '—';
}

/**
 * Renders a flexible grid of StatCards from a flat key/value KPI record.
 * Nested objects/arrays are ignored — callers should flatten payloads first.
 */
export function ReportKpiGrid({
  data,
  labels,
  formatValue,
  order,
}: {
  data: Record<string, unknown>;
  labels?: Record<string, string>;
  formatValue?: (key: string, value: unknown) => ReactNode;
  order?: string[];
}) {
  const keys = order?.length
    ? order.filter((k) => k in data)
    : Object.keys(data).filter((k) => {
        const v = data[k];
        return v === null || v === undefined || typeof v !== 'object';
      });

  if (!keys.length) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
      {keys.map((key) => (
        <StatCard
          key={key}
          label={labels?.[key] ?? humanizeKey(key)}
          value={
            formatValue
              ? formatValue(key, data[key])
              : defaultFormatValue(key, data[key])
          }
        />
      ))}
    </div>
  );
}

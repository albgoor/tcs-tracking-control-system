import type { ReportDatePreset } from '../types/metric-definitions';
import { REPORT_TIMEZONE } from '../types/metric-definitions';

export function startOfUtcDay(d: Date = new Date()): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );
}

/** Exclusive next UTC day start */
export function endOfUtcDayExclusive(d: Date): Date {
  const start = startOfUtcDay(d);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}

export type ResolvedDateRange = {
  from: Date;
  toExclusive: Date;
  timezone: typeof REPORT_TIMEZONE;
  preset?: ReportDatePreset;
};

/**
 * Resolve report date range.
 * Inclusive start at UTC midnight; exclusive end (next-day boundary).
 * Custom: `from`/`to` ISO dates — if only dates, treat as UTC days.
 */
export function resolveReportDateRange(input: {
  preset?: ReportDatePreset | string;
  from?: string;
  to?: string;
  now?: Date;
}): ResolvedDateRange {
  const now = input.now ?? new Date();
  const todayStart = startOfUtcDay(now);

  const preset = (input.preset as ReportDatePreset | undefined) || undefined;

  if (preset === 'today') {
    return {
      from: todayStart,
      toExclusive: endOfUtcDayExclusive(now),
      timezone: REPORT_TIMEZONE,
      preset,
    };
  }
  if (preset === 'yesterday') {
    const y = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    return {
      from: y,
      toExclusive: todayStart,
      timezone: REPORT_TIMEZONE,
      preset,
    };
  }
  if (preset === 'last7') {
    return {
      from: new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000),
      toExclusive: endOfUtcDayExclusive(now),
      timezone: REPORT_TIMEZONE,
      preset,
    };
  }
  if (preset === 'last30') {
    return {
      from: new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000),
      toExclusive: endOfUtcDayExclusive(now),
      timezone: REPORT_TIMEZONE,
      preset,
    };
  }
  if (preset === 'thisMonth') {
    const from = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
    );
    return {
      from,
      toExclusive: endOfUtcDayExclusive(now),
      timezone: REPORT_TIMEZONE,
      preset,
    };
  }
  if (preset === 'previousMonth') {
    const from = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0),
    );
    const toExclusive = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
    );
    return { from, toExclusive, timezone: REPORT_TIMEZONE, preset };
  }

  // custom or missing preset
  let from = input.from
    ? new Date(input.from)
    : new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
  let to = input.to ? new Date(input.to) : now;

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new Error('Invalid date range');
  }

  // If `to` looks like a date-only (midnight UTC), treat as inclusive day → exclusive next
  if (input.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to.trim())) {
    to = endOfUtcDayExclusive(to);
  } else if (to.getTime() <= from.getTime()) {
    to = endOfUtcDayExclusive(to);
  }

  if (input.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from.trim())) {
    from = startOfUtcDay(from);
  }

  return {
    from,
    toExclusive: to,
    timezone: REPORT_TIMEZONE,
    preset: preset ?? 'custom',
  };
}

export function prismaDateRange(
  field: string,
  range: ResolvedDateRange,
): Record<string, { gte: Date; lt: Date }> {
  return {
    [field]: { gte: range.from, lt: range.toExclusive },
  };
}

export function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function rowsToCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ];
  return `\uFEFF${lines.join('\n')}`;
}

export function average(nums: number[]): number {
  if (!nums.length) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

export function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

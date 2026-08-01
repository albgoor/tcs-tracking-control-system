import {
  average,
  median,
  resolveReportDateRange,
  rowsToCsv,
} from './utils/report-date.util';

describe('resolveReportDateRange — UTC boundaries', () => {
  const now = new Date(Date.UTC(2026, 7, 15, 14, 30, 0)); // 2026-08-15T14:30:00Z

  it('resolves "today" to UTC midnight through the next UTC midnight (exclusive)', () => {
    const range = resolveReportDateRange({ preset: 'today', now });
    expect(range.from.toISOString()).toBe('2026-08-15T00:00:00.000Z');
    expect(range.toExclusive.toISOString()).toBe('2026-08-16T00:00:00.000Z');
    expect(range.timezone).toBe('UTC');
  });

  it('resolves "yesterday" to the prior full UTC day', () => {
    const range = resolveReportDateRange({ preset: 'yesterday', now });
    expect(range.from.toISOString()).toBe('2026-08-14T00:00:00.000Z');
    expect(range.toExclusive.toISOString()).toBe('2026-08-15T00:00:00.000Z');
  });

  it('resolves "last7" to a 7-UTC-day window ending at tomorrow midnight (exclusive)', () => {
    const range = resolveReportDateRange({ preset: 'last7', now });
    expect(range.from.toISOString()).toBe('2026-08-09T00:00:00.000Z');
    expect(range.toExclusive.toISOString()).toBe('2026-08-16T00:00:00.000Z');
  });

  it('treats date-only custom from/to as inclusive UTC days (exclusive next-day end)', () => {
    const range = resolveReportDateRange({
      from: '2026-08-01',
      to: '2026-08-03',
      now,
    });
    expect(range.from.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(range.toExclusive.toISOString()).toBe('2026-08-04T00:00:00.000Z');
    expect(range.preset).toBe('custom');
  });

  it('defaults custom range to the last 29 days through "now" when no from/to is provided', () => {
    const range = resolveReportDateRange({ now });
    expect(range.from.toISOString()).toBe('2026-07-17T00:00:00.000Z');
    expect(range.toExclusive.toISOString()).toBe(now.toISOString());
  });

  it('throws on invalid custom dates', () => {
    expect(() => resolveReportDateRange({ from: 'not-a-date', now })).toThrow(
      'Invalid date range',
    );
  });
});

describe('average / median', () => {
  it('rounds to the nearest integer and handles empty input', () => {
    expect(average([1, 2, 3, 4])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(3);
    expect(average([])).toBe(0);
    expect(median([])).toBe(0);
    expect(median([1, 2, 3])).toBe(2);
  });
});

describe('rowsToCsv', () => {
  it('prefixes a UTF-8 BOM and escapes commas/quotes', () => {
    const csv = rowsToCsv(['A', 'B'], [['x,y', 'z"w']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"x,y"');
    expect(csv).toContain('"z""w"');
  });
});

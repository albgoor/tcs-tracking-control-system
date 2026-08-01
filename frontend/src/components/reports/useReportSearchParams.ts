import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ReportParams } from '@/services/endpoints';

export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'thisMonth'
  | 'previousMonth'
  | 'custom';

export const REPORT_DATE_PRESETS: ReportDatePreset[] = [
  'today',
  'yesterday',
  'last7',
  'last30',
  'thisMonth',
  'previousMonth',
  'custom',
];

const DEFAULT_PRESET: ReportDatePreset = 'last30';
const DEFAULT_PAGE_SIZE = 25;

/**
 * Syncs Reports filter state (tab, date range, status, search, pagination, and
 * tab-specific filters) with URL search params so filtered views are shareable
 * and survive refresh/back-navigation.
 */
export function useReportSearchParams(defaultTab: string) {
  const [params, setParams] = useSearchParams();

  const tab = params.get('tab') || defaultTab;
  const preset = (params.get('preset') as ReportDatePreset) || DEFAULT_PRESET;
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const status = params.get('status') || '';
  const q = params.get('q') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Math.max(1, Number(params.get('pageSize')) || DEFAULT_PAGE_SIZE);
  const queueMode = params.get('queueMode') || 'live';
  const vehicleType = params.get('vehicleType') || '';
  const companyId = params.get('companyId') || '';

  const patch = useCallback(
    (
      updates: Record<string, string | number | undefined>,
      opts: { keepPage?: boolean } = {},
    ) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(updates)) {
        if (value === undefined || value === '') next.delete(key);
        else next.set(key, String(value));
      }
      if (!opts.keepPage && !('page' in updates)) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const setTab = useCallback(
    (value: string) => {
      const next = new URLSearchParams();
      next.set('tab', value);
      setParams(next, { replace: true });
    },
    [setParams],
  );

  const setPreset = useCallback((value: string) => patch({ preset: value }), [patch]);
  const setFrom = useCallback((value: string) => patch({ from: value }), [patch]);
  const setTo = useCallback((value: string) => patch({ to: value }), [patch]);
  const setStatus = useCallback((value: string) => patch({ status: value }), [patch]);
  const setQ = useCallback((value: string) => patch({ q: value }), [patch]);
  /** Applies several filter fields atomically (avoids losing updates to stale closures). */
  const applyFilters = useCallback(
    (updates: { preset?: string; from?: string; to?: string; status?: string; q?: string }) =>
      patch(updates),
    [patch],
  );
  const setPage = useCallback(
    (value: number) => patch({ page: value }, { keepPage: true }),
    [patch],
  );
  const setPageSize = useCallback((value: number) => patch({ pageSize: value }), [patch]);
  const setQueueMode = useCallback((value: string) => patch({ queueMode: value }), [patch]);
  const setVehicleType = useCallback((value: string) => patch({ vehicleType: value }), [patch]);
  const setCompanyId = useCallback((value: string) => patch({ companyId: value }), [patch]);

  const reset = useCallback(() => {
    const next = new URLSearchParams();
    next.set('tab', tab);
    setParams(next, { replace: true });
  }, [setParams, tab]);

  const toParams = useCallback((): ReportParams => {
    const base: ReportParams = {
      page,
      pageSize,
      status: status || undefined,
      q: q || undefined,
      vehicleType: vehicleType || undefined,
      companyId: companyId || undefined,
      queueMode: queueMode || undefined,
    };
    if (preset === 'custom') {
      base.preset = 'custom';
      base.from = from || undefined;
      base.to = to || undefined;
    } else {
      base.preset = preset;
    }
    return base;
  }, [page, pageSize, status, q, vehicleType, companyId, queueMode, preset, from, to]);

  return useMemo(
    () => ({
      tab,
      preset,
      from,
      to,
      status,
      q,
      page,
      pageSize,
      queueMode,
      vehicleType,
      companyId,
      setTab,
      setPreset,
      setFrom,
      setTo,
      setStatus,
      setQ,
      setPage,
      setPageSize,
      setQueueMode,
      setVehicleType,
      setCompanyId,
      applyFilters,
      reset,
      toParams,
    }),
    [
      tab,
      preset,
      from,
      to,
      status,
      q,
      page,
      pageSize,
      queueMode,
      vehicleType,
      companyId,
      setTab,
      setPreset,
      setFrom,
      setTo,
      setStatus,
      setQ,
      setPage,
      setPageSize,
      setQueueMode,
      setVehicleType,
      setCompanyId,
      applyFilters,
      reset,
      toParams,
    ],
  );
}

export type UseReportSearchParams = ReturnType<typeof useReportSearchParams>;

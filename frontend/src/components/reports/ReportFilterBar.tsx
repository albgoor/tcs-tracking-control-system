import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Field, Input, Select } from '@/components/ui';
import { REPORT_DATE_PRESETS } from './useReportSearchParams';

export type ReportFilterValue = {
  preset: string;
  from: string;
  to: string;
  status: string;
  q: string;
};

export type ReportStatusOption = { value: string; label: string };

export function ReportFilterBar({
  value,
  onApply,
  onReset,
  onRefresh,
  refreshing,
  showStatus = true,
  showSearch = true,
  statusOptions = [],
  extra,
}: {
  value: ReportFilterValue;
  onApply: (next: ReportFilterValue) => void;
  onReset: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  showStatus?: boolean;
  showSearch?: boolean;
  statusOptions?: ReportStatusOption[];
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  return (
    <Card className="sticky top-2 z-10 mb-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Field label={t('reports.filters.preset')}>
          <Select
            value={draft.preset}
            onChange={(e) => setDraft((d) => ({ ...d, preset: e.target.value }))}
          >
            {REPORT_DATE_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {t(`reports.presets.${preset}`)}
              </option>
            ))}
          </Select>
        </Field>

        {draft.preset === 'custom' ? (
          <>
            <Field label={t('reports.filters.from')}>
              <Input
                type="date"
                value={draft.from}
                onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              />
            </Field>
            <Field label={t('reports.filters.to')}>
              <Input
                type="date"
                value={draft.to}
                onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              />
            </Field>
          </>
        ) : null}

        {showStatus ? (
          <Field label={t('common.status')}>
            <Select
              value={draft.status}
              onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
            >
              <option value="">{t('common.all')}</option>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {showSearch ? (
          <Field label={t('common.search')}>
            <Input
              value={draft.q}
              onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
              placeholder={t('reports.filters.searchPlaceholder')}
            />
          </Field>
        ) : null}

        {extra}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-(--border-soft) pt-4">
        <Button
          type="button"
          variant="secondary"
          className="min-h-9 px-3.5"
          onClick={onReset}
        >
          {t('reports.filters.reset')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="min-h-9 px-3.5"
          onClick={onRefresh}
          disabled={refreshing}
        >
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : undefined} />
          {t('reports.refresh')}
        </Button>
        <Button
          type="button"
          className="min-h-9 px-4"
          onClick={() => onApply(draft)}
        >
          {t('reports.filters.apply')}
        </Button>
      </div>
    </Card>
  );
}

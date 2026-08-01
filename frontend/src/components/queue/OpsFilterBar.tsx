import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  Field,
  Input,
  SearchInput,
  Select,
} from '@/components/ui';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate } from '@/utils/format';
import type { CargoCategory } from '@/services/endpoints';

export type OpsFilters = {
  q: string;
  status: string;
  permitStatus: string;
  documentStatus: string;
  loadingLocation: string;
  companyId: string;
  cargoCategoryId: string;
};

const QUEUE_STATUSES = [
  'STANDING',
  'CALLED',
  'PRELIMINARY',
  'FINAL_CONFIRMED',
  'DOCUMENT_ISSUED',
  'READY_FOR_LOADING',
];

const PERMIT_STATUSES = [
  'GENERATED',
  'ISSUED',
  'ACTIVATED',
  'USED',
  'EXPIRED',
  'REVOKED',
];

const DOCUMENT_STATUSES = [
  'PREPARED',
  'GENERATED',
  'PRINTED',
  'ISSUED',
  'IN_USE',
  'COMPLETED',
];

export function OpsFilterBar({
  filters,
  onChange,
  onRefresh,
  lastUpdated,
  showCompanyFilter,
  companies,
  cargoCategories,
  refreshing,
}: {
  filters: OpsFilters;
  onChange: <K extends keyof OpsFilters>(key: K, value: OpsFilters[K]) => void;
  onRefresh: () => void;
  lastUpdated?: number;
  showCompanyFilter?: boolean;
  companies?: Array<{ id: string; name: string }>;
  cargoCategories?: CargoCategory[];
  refreshing?: boolean;
}) {
  const { t, i18n } = useTranslation();

  return (
    <Card className="sticky top-[calc(var(--header-h)+0.75rem)] z-10 mb-5 space-y-3 bg-(--surface)/92 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[10px] font-extrabold uppercase tracking-[0.15em] text-(--text-subtle)">
          {t('common.filters')}
        </div>
        <div className="flex items-center gap-3">
          {lastUpdated ? (
            <span className="text-[11px] text-(--text-muted)" dir="ltr">
              {t('queueOps.lastUpdated')}: {formatDate(new Date(lastUpdated))}
            </span>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            {t('queueOps.refresh')}
          </Button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
        <SearchInput
          value={filters.q}
          onChange={(value) => onChange('q', value)}
          placeholder={t('queueOps.searchPlaceholder')}
          className="mb-0 max-w-none"
        />
        <Field label={t('queueOps.filters.queueStatus')}>
          <Select
            value={filters.status}
            onChange={(e) => onChange('status', e.target.value)}
          >
            <option value="">{t('common.all')}</option>
            {QUEUE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {enumLabel(t, 'statuses', value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('queueOps.filters.permitStatus')}>
          <Select
            value={filters.permitStatus}
            onChange={(e) => onChange('permitStatus', e.target.value)}
          >
            <option value="">{t('common.all')}</option>
            {PERMIT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {enumLabel(t, 'permitStatuses', value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('queueOps.filters.documentStatus')}>
          <Select
            value={filters.documentStatus}
            onChange={(e) => onChange('documentStatus', e.target.value)}
          >
            <option value="">{t('common.all')}</option>
            {DOCUMENT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {enumLabel(t, 'documentStatuses', value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('queueOps.filters.loadingLocation')}>
          <Input
            value={filters.loadingLocation}
            onChange={(e) => onChange('loadingLocation', e.target.value)}
          />
        </Field>
        {showCompanyFilter ? (
          <Field label={t('queueOps.filters.company')}>
            <Select
              value={filters.companyId}
              onChange={(e) => onChange('companyId', e.target.value)}
            >
              <option value="">{t('common.all')}</option>
              {(companies ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {cargoCategories && cargoCategories.length ? (
          <Field label={t('requests.cargoCategory')}>
            <Select
              value={filters.cargoCategoryId}
              onChange={(e) => onChange('cargoCategoryId', e.target.value)}
            >
              <option value="">{t('common.all')}</option>
              {cargoCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {i18n.language === 'ar' ? c.nameAr : c.nameEn}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
    </Card>
  );
}

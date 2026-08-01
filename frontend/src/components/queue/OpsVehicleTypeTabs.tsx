import { useTranslation } from 'react-i18next';
import { cn } from '@/utils/cn';
import { enumLabel } from '@/utils/enum-labels';

const VEHICLE_TYPE_TABS = [
  'TRUCK',
  'TRACTOR_HEAD',
  'FLATBED',
  'TANKER',
  'DUMP_TRUCK',
  'REFRIGERATED',
] as const;

export function OpsVehicleTypeTabs({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      role="tablist"
      aria-label={t('common.type')}
      className="mb-5 flex flex-wrap gap-1 rounded-xl border border-(--border-soft) bg-(--surface) p-1.5 shadow-(--shadow-xs)"
    >
      <button
        type="button"
        role="tab"
        aria-selected={value === ''}
        onClick={() => onChange('')}
        className={cn(
          'rounded-lg px-3.5 py-2 text-[13px] font-bold transition',
          value === ''
            ? 'bg-(--accent) text-white shadow-lg shadow-orange-500/15'
            : 'text-(--text-muted) hover:bg-(--surface-muted) hover:text-(--text)',
        )}
      >
        {t('queueOps.tabs.allTypes')}
      </button>
      {VEHICLE_TYPE_TABS.map((vt) => (
        <button
          key={vt}
          type="button"
          role="tab"
          aria-selected={value === vt}
          onClick={() => onChange(vt)}
          className={cn(
            'rounded-lg px-3.5 py-2 text-[13px] font-bold transition',
            value === vt
              ? 'bg-(--accent) text-white shadow-lg shadow-orange-500/15'
              : 'text-(--text-muted) hover:bg-(--surface-muted) hover:text-(--text)',
          )}
        >
          {enumLabel(t, 'vehicleTypes', vt)}
        </button>
      ))}
    </div>
  );
}

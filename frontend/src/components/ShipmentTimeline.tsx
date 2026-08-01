import { Check, Circle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui';
import { enumLabel } from '@/utils/enum-labels';
import { cn } from '@/utils/cn';

const lifecycle = [
  'DRAFT',
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'ASSIGNED',
  'LOADING',
  'IN_TRANSIT',
  'DELIVERED',
  'COMPLETED',
];

export function ShipmentTimeline({ status }: { status: string }) {
  const { t } = useTranslation();
  const normalized =
    status === 'RETURNED_FOR_REVISION'
      ? 'DRAFT'
      : status;
  const currentIndex = lifecycle.indexOf(normalized);
  const isTerminalException = ['REJECTED', 'CANCELLED'].includes(status);

  return (
    <Card className="overflow-hidden">
      <div className="mb-6">
        <h2 className="text-lg font-black">{t('requests.timeline')}</h2>
        <p className="mt-1 text-sm text-(--text-muted)">
          {t('requests.timelineDescription')}
        </p>
      </div>
      {isTerminalException ? (
        <div className="rounded-2xl border border-[color-mix(in_srgb,var(--danger)_25%,transparent)] bg-(--danger-soft) p-4 text-sm font-bold text-(--danger)">
          {enumLabel(t, 'statuses', status)}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-[760px] items-start">
            {lifecycle.map((step, index) => {
              const complete = currentIndex >= index;
              const current = currentIndex === index;
              return (
                <div key={step} className="relative flex flex-1 flex-col items-center">
                  {index > 0 ? (
                    <div
                      className={cn(
                        'absolute end-1/2 top-4 h-0.5 w-full',
                        currentIndex >= index
                          ? 'bg-(--accent)'
                          : 'bg-(--border)',
                      )}
                    />
                  ) : null}
                  <div
                    className={cn(
                      'relative z-10 grid h-8 w-8 place-items-center rounded-full border-2 transition',
                      complete
                        ? 'border-(--accent) bg-(--accent) text-white'
                        : 'border-(--border) bg-(--surface) text-(--text-subtle)',
                      current && 'ring-4 ring-(--accent-soft)',
                    )}
                  >
                    {complete ? <Check size={15} /> : <Circle size={10} />}
                  </div>
                  <span
                    className={cn(
                      'mt-3 px-1 text-center text-xs font-semibold',
                      complete ? 'text-(--text)' : 'text-(--text-muted)',
                    )}
                  >
                    {enumLabel(t, 'statuses', step)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

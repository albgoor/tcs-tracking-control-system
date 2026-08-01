import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock3 } from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatClockDate, formatClockTime, formatUtcOffset } from '@/utils/format';

export function LiveClock({ className, compact }: { className?: string; compact?: boolean }) {
  const { i18n, t } = useTranslation();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Re-render when language changes so Intl locale updates immediately.
  void i18n.language;

  const time = formatClockTime(now);
  const date = formatClockDate(now);
  const utcOffset = formatUtcOffset(now);

  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-xl border border-(--border-soft) bg-(--surface-muted) px-3 py-2',
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
      title={t('common.currentTime')}
    >
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-(--accent-soft) text-(--accent)">
        <Clock3 size={15} aria-hidden="true" />
      </div>
      <div className="min-w-0 leading-tight" dir="ltr">
        <div className="flex items-baseline gap-1.5 text-sm font-bold tabular-nums tracking-tight text-(--text)">
          <span>{time}</span>
          <span className="text-[10px] font-semibold text-(--text-muted)">
            {utcOffset}
          </span>
        </div>
        {!compact ? (
          <div className="truncate text-[11px] font-medium text-(--text-muted)">
            {date}
          </div>
        ) : null}
      </div>
    </div>
  );
}

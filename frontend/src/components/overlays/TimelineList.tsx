import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type TimelineItem = {
  id: string;
  title: string;
  description?: string;
  timestamp?: string | Date | null;
  meta?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger';
};

const toneDot: Record<NonNullable<TimelineItem['tone']>, string> = {
  default: 'bg-(--border-strong)',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
};

export function TimelineList({
  items,
  empty,
  className,
}: {
  items: TimelineItem[];
  empty?: ReactNode;
  className?: string;
}) {
  if (!items.length) {
    return (
      <p className="text-sm text-(--text-muted)">
        {empty ?? 'No events.'}
      </p>
    );
  }

  return (
    <ol className={cn('relative space-y-4 border-s border-(--border-soft) ps-4', className)}>
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span
            className={cn(
              'absolute -start-[1.15rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-(--surface)',
              toneDot[item.tone ?? 'default'],
            )}
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-medium text-(--text)">{item.title}</p>
            {item.timestamp ? (
              <time className="text-xs text-(--text-muted)">
                {typeof item.timestamp === 'string'
                  ? item.timestamp
                  : item.timestamp.toLocaleString()}
              </time>
            ) : null}
          </div>
          {item.description ? (
            <p className="mt-0.5 text-sm text-(--text-muted)">{item.description}</p>
          ) : null}
          {item.meta ? <div className="mt-1">{item.meta}</div> : null}
        </li>
      ))}
    </ol>
  );
}

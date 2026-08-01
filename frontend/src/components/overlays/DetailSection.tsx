import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export function DetailSection({
  title,
  children,
  className,
  actions,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={cn('space-y-3', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3">
          {title ? (
            <h3 className="text-sm font-semibold uppercase tracking-wide text-(--text-muted)">
              {title}
            </h3>
          ) : (
            <span />
          )}
          {actions}
        </div>
      )}
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function DetailRow({
  label,
  value,
  children,
}: {
  label: string;
  value?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(7rem,35%)_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-(--text-muted)">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-(--text)">
        {children ?? value ?? '—'}
      </dd>
    </div>
  );
}

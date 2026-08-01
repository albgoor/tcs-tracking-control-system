import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { cn } from '@/utils/cn';

export function QueuePositionChip({ position }: { position?: number | null }) {
  const { t } = useTranslation();
  if (position == null) return <span className="text-(--text-subtle)">—</span>;
  return (
    <Badge tone="info">
      {t('queueOps.position', { n: position })}
    </Badge>
  );
}

export function QueueMonitoringBadge({
  flags,
}: {
  flags?: {
    longWait?: boolean;
    expiredOffer?: boolean;
    stuck?: boolean;
    repeatCancels?: boolean;
  } | null;
}) {
  const { t } = useTranslation();
  if (!flags) return null;
  const items: { key: string; tone: 'warning' | 'danger' | 'info' }[] = [];
  if (flags.longWait) items.push({ key: 'longWait', tone: 'warning' });
  if (flags.expiredOffer) items.push({ key: 'expiredOffer', tone: 'danger' });
  if (flags.stuck) items.push({ key: 'stuck', tone: 'danger' });
  if (flags.repeatCancels) items.push({ key: 'repeatCancels', tone: 'warning' });
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <Badge key={i.key} tone={i.tone}>
          {t(`queueOps.flags.${i.key}`)}
        </Badge>
      ))}
    </div>
  );
}

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function WaitingTimer({
  waitingSince,
  waitingSeconds,
}: {
  waitingSince?: string | Date | null;
  waitingSeconds?: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  let seconds = waitingSeconds ?? null;
  if (waitingSince) {
    const start = new Date(waitingSince).getTime();
    if (!Number.isNaN(start)) seconds = Math.max(0, Math.floor((now - start) / 1000));
  }
  if (seconds == null) return <span className="text-(--text-subtle)">—</span>;
  return (
    <span className="tabular-nums font-semibold" dir="ltr">
      {formatDuration(seconds)}
    </span>
  );
}

export function CountdownTimer({ expiresAt }: { expiresAt?: string | Date | null }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (!expiresAt) return null;
  const end = new Date(expiresAt).getTime();
  if (Number.isNaN(end)) return null;
  const remaining = Math.floor((end - now) / 1000);
  const expired = remaining <= 0;
  return (
    <span
      className={cn(
        'tabular-nums text-xs font-bold',
        expired ? 'text-(--danger)' : 'text-(--warning)',
      )}
      dir="ltr"
    >
      {expired
        ? t('queueOps.expired')
        : t('queueOps.countdown', { time: formatDuration(remaining) })}
    </span>
  );
}

export function QueueStepBadge({
  status,
  currentStep,
}: {
  status?: string | null;
  currentStep?: string | null;
}) {
  return <StatusBadge status={currentStep || status || 'WAITING'} />;
}

export function QueueTimelinePanel({
  events,
}: {
  events: Array<{
    id: string;
    eventType: string;
    title: string;
    body?: string | null;
    createdAt: string;
    actorUser?: { fullName?: string; role?: string } | null;
  }>;
}) {
  const { t } = useTranslation();
  if (!events.length) {
    return (
      <p className="text-sm text-(--text-muted)">{t('queueOps.timelineEmpty')}</p>
    );
  }
  return (
    <ol className="space-y-3">
      {events.map((e) => (
        <li
          key={e.id}
          className="rounded-xl border border-(--border-soft) bg-(--surface-muted) px-3 py-2.5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-sm font-bold">{e.title}</div>
            <time className="text-[11px] text-(--text-muted)" dir="ltr">
              {new Date(e.createdAt).toLocaleString()}
            </time>
          </div>
          {e.body ? (
            <p className="mt-1 text-xs text-(--text-muted)">{e.body}</p>
          ) : null}
          <div className="mt-1 text-[11px] text-(--text-subtle)">
            {e.eventType}
            {e.actorUser?.fullName ? ` · ${e.actorUser.fullName}` : ''}
          </div>
        </li>
      ))}
    </ol>
  );
}

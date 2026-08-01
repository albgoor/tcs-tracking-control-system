import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui';
import { enumLabel } from '@/utils/enum-labels';

type BadgeTone = 'default' | 'success' | 'warning' | 'danger' | 'info';

const toneByStatus: Record<string, BadgeTone> = {
  ACTIVE: 'success',
  APPROVED: 'info',
  ASSIGNED: 'info',
  IN_TRANSIT: 'info',
  LOADING: 'info',
  PENDING: 'warning',
  UNDER_REVIEW: 'warning',
  RETURNED_FOR_REVISION: 'warning',
  WAITING: 'warning',
  CALLED: 'warning',
  PENDING_ASSIGNMENT: 'warning',
  PRELIMINARY: 'warning',
  REJECTED: 'danger',
  CANCELLED: 'danger',
  SUSPENDED: 'danger',
  EXPIRED: 'danger',
  NO_RESPONSE: 'danger',
  COMPLETED: 'default',
  DELIVERED: 'default',
  DOCUMENT_ISSUED: 'default',
  FINAL_CONFIRMED: 'success',
  READY_FOR_LOADING: 'info',
  STANDING: 'default',
  RESOLVED: 'success',
  FULLY_ALLOCATED: 'info',
  PARTIALLY_ALLOCATED: 'warning',
  CONFIRMED: 'success',
  GENERATED: 'warning',
  ISSUED: 'info',
  ACTIVATED: 'success',
  USED: 'default',
  REVOKED: 'danger',
  PREPARED: 'warning',
  PRINTED: 'info',
  IN_USE: 'success',
  VOID: 'danger',
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const label =
    t(`documentStatuses.${status}`, { defaultValue: '' }) ||
    enumLabel(t, 'statuses', status);

  return (
    <Badge tone={toneByStatus[status] ?? 'default'}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </Badge>
  );
}

/** Pure helpers for Phase 05B queue ops aggregations (unit-testable). */

export type OpsCurrentStep =
  | 'STANDING'
  | 'CALLED'
  | 'WAITING_ENTRY'
  | 'PRELIMINARY'
  | 'FINAL_CONFIRMED'
  | 'READY_FOR_LOADING'
  | 'DOCUMENT_ISSUED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'SUSPENDED';

export function waitingSecondsSince(
  waitingSince: Date | string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!waitingSince) return null;
  const start = waitingSince instanceof Date ? waitingSince : new Date(waitingSince);
  if (Number.isNaN(start.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
}

export function expectedCallAt(
  position: number | null | undefined,
  offerTtlMinutes: number,
  from: Date = new Date(),
): Date | null {
  if (!position || position < 1) return null;
  const minutes = Math.max(0, (position - 1) * Math.max(1, offerTtlMinutes));
  return new Date(from.getTime() + minutes * 60_000);
}

export function isLongWait(
  waitingSeconds: number | null | undefined,
  longWaitMinutes: number,
): boolean {
  if (waitingSeconds == null) return false;
  return waitingSeconds >= longWaitMinutes * 60;
}

export function isStuckYard(
  status: string,
  updatedAt: Date | string | null | undefined,
  stuckMinutes: number,
  now: Date = new Date(),
): boolean {
  if (!['PRELIMINARY', 'FINAL_CONFIRMED', 'DOCUMENT_ISSUED'].includes(status)) {
    return false;
  }
  if (!updatedAt) return false;
  const at = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  if (Number.isNaN(at.getTime())) return false;
  return now.getTime() - at.getTime() >= stuckMinutes * 60_000;
}

export function resolveCurrentStep(input: {
  queueSuspended?: boolean;
  offerStatus?: string | null;
  entryStatus?: string | null;
  slotStatus?: string | null;
  standingOnly?: boolean;
}): OpsCurrentStep {
  if (input.queueSuspended) return 'SUSPENDED';
  if (input.entryStatus === 'CANCELLED' || input.slotStatus === 'CANCELLED') {
    return 'CANCELLED';
  }
  if (input.entryStatus === 'EXPIRED') return 'EXPIRED';
  if (input.entryStatus === 'COMPLETED') return 'COMPLETED';
  if (input.entryStatus === 'DOCUMENT_ISSUED' || input.slotStatus === 'DOCUMENT_ISSUED') {
    return 'DOCUMENT_ISSUED';
  }
  if (input.slotStatus === 'READY_FOR_LOADING') return 'READY_FOR_LOADING';
  if (input.slotStatus === 'FINAL_CONFIRMED') return 'FINAL_CONFIRMED';
  if (input.slotStatus === 'PRELIMINARY') return 'PRELIMINARY';
  if (input.offerStatus === 'PENDING') return 'CALLED';
  if (input.entryStatus === 'CALLED') return 'CALLED';
  if (input.entryStatus === 'WAITING') return 'WAITING_ENTRY';
  if (input.standingOnly) return 'STANDING';
  return 'STANDING';
}

export function startOfUtcDay(d: Date = new Date()): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );
}

export function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function canForceMove(role: string): boolean {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

export function canSuspendQueue(role: string): boolean {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

export function canReopenEntry(role: string): boolean {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

export function canCallNext(role: string): boolean {
  return (
    role === 'ADMIN' ||
    role === 'SUPERVISOR' ||
    role === 'LOGISTICS_OPERATOR'
  );
}

/** Phase 10: ops roles allowed to skip a pending queue offer. */
export function canSkipOffer(role: string): boolean {
  return (
    role === 'ADMIN' ||
    role === 'SUPERVISOR' ||
    role === 'LOGISTICS_OPERATOR'
  );
}

export type QueueOpsTenantScope = {
  companyId?: string;
  ownerUserId?: string;
  driverUserId?: string;
} | null;

/**
 * Pure tenant-scope predicate for queue ops board/detail rows.
 * `scope === null` means unscoped (ops roles see everything).
 */
export function matchesTenantScope(
  scope: QueueOpsTenantScope,
  ctx: {
    companyId?: string | null;
    vehicleOwnerUserId?: string | null;
    driverUserId?: string | null;
  },
): boolean {
  if (!scope) return true;
  if (scope.companyId) {
    return ctx.companyId === scope.companyId;
  }
  if (scope.ownerUserId || scope.driverUserId) {
    return (
      (!!scope.ownerUserId && ctx.vehicleOwnerUserId === scope.ownerUserId) ||
      (!!scope.driverUserId && ctx.driverUserId === scope.driverUserId)
    );
  }
  return true;
}

export type QueueOpsRowKind = 'offer' | 'slot' | 'standing';

/** Parses a board row id of the form `offer:uuid` | `slot:uuid` | `standing:uuid`. */
export function parseRowKey(
  rowKey: string,
): { kind: QueueOpsRowKind; id: string } | null {
  const idx = rowKey.indexOf(':');
  if (idx <= 0) return null;
  const kind = rowKey.slice(0, idx);
  const id = rowKey.slice(idx + 1);
  if (!id) return null;
  if (kind !== 'offer' && kind !== 'slot' && kind !== 'standing') return null;
  return { kind, id };
}

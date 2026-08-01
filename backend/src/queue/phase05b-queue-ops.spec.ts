import {
  canCallNext,
  canForceMove,
  canReopenEntry,
  canSuspendQueue,
  csvEscape,
  expectedCallAt,
  isLongWait,
  isStuckYard,
  resolveCurrentStep,
  waitingSecondsSince,
} from './queue-ops.helpers';

describe('Phase 05B queue ops helpers', () => {
  it('computes waiting seconds', () => {
    const now = new Date('2026-07-29T12:00:00Z');
    const since = new Date('2026-07-29T11:59:00Z');
    expect(waitingSecondsSince(since, now)).toBe(60);
    expect(waitingSecondsSince(null, now)).toBeNull();
  });

  it('estimates expected call from position and TTL', () => {
    const from = new Date('2026-07-29T12:00:00Z');
    expect(expectedCallAt(1, 30, from)?.toISOString()).toBe(from.toISOString());
    expect(expectedCallAt(3, 30, from)?.toISOString()).toBe(
      new Date('2026-07-29T13:00:00Z').toISOString(),
    );
    expect(expectedCallAt(null, 30, from)).toBeNull();
  });

  it('flags long wait and stuck yard states', () => {
    expect(isLongWait(3600, 60)).toBe(true);
    expect(isLongWait(3599, 60)).toBe(false);
    const now = new Date('2026-07-29T14:00:00Z');
    expect(
      isStuckYard('PRELIMINARY', '2026-07-29T11:00:00Z', 120, now),
    ).toBe(true);
    expect(
      isStuckYard('DOCUMENT_ISSUED', '2026-07-29T11:00:00Z', 120, now),
    ).toBe(true);
    expect(isStuckYard('PENDING_ASSIGNMENT', '2026-07-29T11:00:00Z', 120, now)).toBe(
      false,
    );
  });

  it('resolves current step from layered statuses', () => {
    expect(resolveCurrentStep({ standingOnly: true })).toBe('STANDING');
    expect(resolveCurrentStep({ offerStatus: 'PENDING' })).toBe('CALLED');
    expect(resolveCurrentStep({ slotStatus: 'READY_FOR_LOADING' })).toBe(
      'READY_FOR_LOADING',
    );
    expect(resolveCurrentStep({ slotStatus: 'DOCUMENT_ISSUED' })).toBe(
      'DOCUMENT_ISSUED',
    );
    expect(resolveCurrentStep({ entryStatus: 'DOCUMENT_ISSUED' })).toBe(
      'DOCUMENT_ISSUED',
    );
    expect(resolveCurrentStep({ queueSuspended: true })).toBe('SUSPENDED');
    expect(resolveCurrentStep({ entryStatus: 'EXPIRED' })).toBe('EXPIRED');
  });

  it('escapes CSV values', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('plain')).toBe('plain');
  });

  it('enforces logistics vs authority queue capabilities', () => {
    expect(canCallNext('CONTROLLER')).toBe(false);
    expect(canCallNext('LOGISTICS_OPERATOR')).toBe(true);
    expect(canForceMove('CONTROLLER')).toBe(false);
    expect(canForceMove('SUPERVISOR')).toBe(true);
    expect(canSuspendQueue('ADMIN')).toBe(true);
    expect(canSuspendQueue('CONTROLLER')).toBe(false);
    expect(canReopenEntry('SUPERVISOR')).toBe(true);
    expect(canReopenEntry('CONTROLLER')).toBe(false);
  });
});

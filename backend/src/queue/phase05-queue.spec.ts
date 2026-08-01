import { AllocationSource, QueueOfferStatus, Role, SlotStatus } from '@prisma/client';

/** Pure helpers for Phase 05 standing queue / offer / cancel contracts. */

export function sortStandingQueue<
  T extends { id: string; queuePositionAt: Date | null },
>(vehicles: T[]): T[] {
  return [...vehicles]
    .filter((v) => v.queuePositionAt != null)
    .sort((a, b) => {
      const ta = a.queuePositionAt!.getTime();
      const tb = b.queuePositionAt!.getTime();
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });
}

export function positionInQueue(
  vehicles: Array<{ id: string; queuePositionAt: Date | null }>,
  vehicleId: string,
): number | null {
  const ordered = sortStandingQueue(vehicles);
  const idx = ordered.findIndex((v) => v.id === vehicleId);
  return idx >= 0 ? idx + 1 : null;
}

export function computeCancelGapSeconds(
  preliminaryAt: Date | null,
  cancelledAt: Date,
): number | null {
  if (!preliminaryAt) return null;
  return Math.max(
    0,
    Math.floor((cancelledAt.getTime() - preliminaryAt.getTime()) / 1000),
  );
}

export function canConvertIndividualSlot(status: SlotStatus): boolean {
  return status === SlotStatus.PENDING_ASSIGNMENT;
}

export function isFilledIndividualSlot(status: SlotStatus): boolean {
  return (
    status === SlotStatus.FINAL_CONFIRMED ||
    status === SlotStatus.READY_FOR_LOADING ||
    status === SlotStatus.DOCUMENT_ISSUED
  );
}

describe('Phase 05 queue contracts', () => {
  it('orders standing queue by queuePositionAt then id', () => {
    const t1 = new Date('2026-01-01T10:00:00Z');
    const t2 = new Date('2026-01-01T11:00:00Z');
    const ordered = sortStandingQueue([
      { id: 'b', queuePositionAt: t2 },
      { id: 'a', queuePositionAt: t1 },
      { id: 'c', queuePositionAt: null },
      { id: 'd', queuePositionAt: t1 },
    ]);
    expect(ordered.map((v) => v.id)).toEqual(['a', 'd', 'b']);
    expect(positionInQueue(ordered, 'd')).toBe(2);
  });

  it('computes cancel gap seconds', () => {
    const prelim = new Date('2026-01-01T10:00:00Z');
    const cancel = new Date('2026-01-01T10:05:00Z');
    expect(computeCancelGapSeconds(prelim, cancel)).toBe(300);
    expect(computeCancelGapSeconds(null, cancel)).toBeNull();
  });

  it('only converts PENDING_ASSIGNMENT individual slots', () => {
    expect(canConvertIndividualSlot(SlotStatus.PENDING_ASSIGNMENT)).toBe(true);
    expect(canConvertIndividualSlot(SlotStatus.PRELIMINARY)).toBe(false);
    expect(canConvertIndividualSlot(SlotStatus.FINAL_CONFIRMED)).toBe(false);
  });

  it('treats final+ as filled', () => {
    expect(isFilledIndividualSlot(SlotStatus.FINAL_CONFIRMED)).toBe(true);
    expect(isFilledIndividualSlot(SlotStatus.READY_FOR_LOADING)).toBe(true);
    expect(isFilledIndividualSlot(SlotStatus.DOCUMENT_ISSUED)).toBe(true);
    expect(isFilledIndividualSlot(SlotStatus.PRELIMINARY)).toBe(false);
  });

  it('keeps enum contracts for source/offer/role', () => {
    expect(AllocationSource.INDIVIDUAL).toBe('INDIVIDUAL');
    expect(QueueOfferStatus.PENDING).toBe('PENDING');
    expect(Role.INDIVIDUAL_CARRIER).toBe('INDIVIDUAL_CARRIER');
  });
});

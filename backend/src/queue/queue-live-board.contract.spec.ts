import { QueueEntryStatus, QueueOfferStatus, SlotStatus } from '@prisma/client';

/**
 * Documents the live-board source contract: only non-terminal queue work.
 */
describe('queue live board terminal exclusion contract', () => {
  const LIVE_SLOT_STATUSES = [
    SlotStatus.PRELIMINARY,
    SlotStatus.FINAL_CONFIRMED,
    SlotStatus.READY_FOR_LOADING,
    SlotStatus.DOCUMENT_ISSUED,
  ];

  const TERMINAL_ENTRY_STATUSES = [
    QueueEntryStatus.COMPLETED,
    QueueEntryStatus.CANCELLED,
    QueueEntryStatus.EXPIRED,
  ];

  it('live slot statuses never include CANCELLED', () => {
    expect(LIVE_SLOT_STATUSES).not.toContain(SlotStatus.CANCELLED);
  });

  it('archive/terminal entry statuses are disjoint from WAITING/CALLED/DOCUMENT_ISSUED', () => {
    const liveEntryLike = [
      QueueEntryStatus.WAITING,
      QueueEntryStatus.CALLED,
      QueueEntryStatus.DOCUMENT_ISSUED,
    ];
    for (const s of TERMINAL_ENTRY_STATUSES) {
      expect(liveEntryLike).not.toContain(s);
    }
  });

  it('pending offers only use PENDING (terminals go to archive no-response)', () => {
    expect(QueueOfferStatus.PENDING).toBe('PENDING');
    expect([
      QueueOfferStatus.EXPIRED,
      QueueOfferStatus.DECLINED,
      QueueOfferStatus.SKIPPED,
    ]).not.toContain(QueueOfferStatus.PENDING);
  });
});

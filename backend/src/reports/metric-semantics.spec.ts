import { QueueEntryStatus } from '@prisma/client';
import { METRIC_DEFINITIONS } from './types/metric-definitions';
import { TERMINAL_QUEUE_ENTRY_STATUSES } from './services/queue-reports.service';

/**
 * Phase 11 metric semantics contract test.
 * These fields are load-bearing: getting them wrong silently corrupts KPIs.
 */
describe('Report metric semantics', () => {
  it('permitsIssued is sourced from Permit.issuedAt, never createdAt', () => {
    expect(METRIC_DEFINITIONS.permitsIssued.source).toBe('Permit');
    expect(METRIC_DEFINITIONS.permitsIssued.dateField).toBe('issuedAt');
    expect(METRIC_DEFINITIONS.permitsIssued.note).toMatch(
      /never use createdAt/i,
    );
  });

  it('documentsIssued is sourced from TransportDocument.officiallyIssuedAt', () => {
    expect(METRIC_DEFINITIONS.documentsIssued.source).toBe('TransportDocument');
    expect(METRIC_DEFINITIONS.documentsIssued.dateField).toBe(
      'officiallyIssuedAt',
    );
    expect(METRIC_DEFINITIONS.documentsIssued.note).toMatch(
      /officiallyIssuedAt/,
    );
  });

  it('approvalRate is derived from TransportCaseApprovalAction.createdAt, never TransportRequest.updatedAt', () => {
    expect(METRIC_DEFINITIONS.approvalRate.source).toBe(
      'TransportCaseApprovalAction',
    );
    expect(METRIC_DEFINITIONS.approvalRate.dateField).toBe('createdAt');
    expect(METRIC_DEFINITIONS.approvalRate.note).toMatch(
      /never TransportRequest\.updatedAt/,
    );
  });

  it('live queue depth excludes terminal QueueEntry statuses (COMPLETED/CANCELLED/EXPIRED)', () => {
    expect(TERMINAL_QUEUE_ENTRY_STATUSES).toEqual(
      expect.arrayContaining([
        QueueEntryStatus.COMPLETED,
        QueueEntryStatus.CANCELLED,
        QueueEntryStatus.EXPIRED,
      ]),
    );
    expect(TERMINAL_QUEUE_ENTRY_STATUSES).toHaveLength(3);
    expect(TERMINAL_QUEUE_ENTRY_STATUSES).not.toContain(
      QueueEntryStatus.WAITING,
    );
    expect(TERMINAL_QUEUE_ENTRY_STATUSES).not.toContain(
      QueueEntryStatus.CALLED,
    );
  });
});

/**
 * Phase 11 metric definitions — source of truth for report semantics.
 * Every KPI: source model, status criteria, date field, ownership, formula, timezone.
 * Timezone: UTC inclusive start / exclusive end day boundaries.
 */

export const REPORT_TIMEZONE = 'UTC';
export const REPORT_EXPORT_MAX_ROWS = 5000;

export type ReportKind =
  | 'executive'
  | 'cases'
  | 'queue'
  | 'fleet'
  | 'permits'
  | 'documents'
  | 'companies'
  | 'drivers'
  | 'exceptions'
  | 'timeline';

export const REPORT_KINDS: ReportKind[] = [
  'executive',
  'cases',
  'queue',
  'fleet',
  'permits',
  'documents',
  'companies',
  'drivers',
  'exceptions',
  'timeline',
];

/** Date presets resolved to UTC ranges in report-date.util.ts */
export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'thisMonth'
  | 'previousMonth'
  | 'custom';

export const METRIC_DEFINITIONS = {
  casesCreated: {
    source: 'TransportRequest',
    dateField: 'createdAt',
    note: 'Soft-deleted excluded',
  },
  casesByStatus: {
    source: 'TransportRequest.status',
    dateField: 'snapshot or ApprovalAction.createdAt when ranged',
  },
  approvalRate: {
    source: 'TransportCaseApprovalAction',
    dateField: 'createdAt',
    formula: 'approvals / (approvals + rejections)',
    note: 'toStatus APPROVED vs REJECTED — never TransportRequest.updatedAt',
  },
  permitsIssued: {
    source: 'Permit',
    dateField: 'issuedAt',
    note: 'Never use createdAt for issued counts',
  },
  documentsIssued: {
    source: 'TransportDocument',
    dateField: 'officiallyIssuedAt',
    note: 'Prefer officiallyIssuedAt over default issuedAt',
  },
  documentsPrinted: {
    source: 'TransportDocument / TransportDocumentPrintLog',
    dateField: 'printedAt | lastPrintedAt | printLogs.printedAt',
  },
  queueLiveDepth: {
    source: 'Vehicle.queuePositionAt + QueueOffer.PENDING + active slots',
    dateField: 'live',
    note: 'Terminal COMPLETED/CANCELLED/EXPIRED excluded',
  },
  queueCancelled: {
    source: 'QueueEntry',
    dateField: 'cancelledAt',
  },
  queueExpired: {
    source: 'QueueEntry / QueueOffer',
    dateField: 'expiredAt / respondedAt for expired offers',
  },
} as const;

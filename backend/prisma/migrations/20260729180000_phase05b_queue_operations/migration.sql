-- Phase 05B: Queue Operations Center

-- Timeline event types for queue lifecycle
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_JOINED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_WAITING';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_CALLED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_NOTIFICATION_SENT';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_PRELIMINARY';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_FINAL';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_READY_FOR_LOADING';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_SKIPPED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_EXPIRED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_NO_RESPONSE';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_CANCELLED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_COMPLETED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_SUSPENDED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_RESUMED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_POSITION_ADJUSTED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'QUEUE_REOPENED';

-- Audit actions
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SKIP';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SUSPEND';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'RESUME';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'REOPEN';

-- Per-request queue suspend
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "queueSuspendedAt" TIMESTAMP(3);
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "queueSuspendedById" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TransportRequest_queueSuspendedById_fkey'
  ) THEN
    ALTER TABLE "TransportRequest"
      ADD CONSTRAINT "TransportRequest_queueSuspendedById_fkey"
      FOREIGN KEY ("queueSuspendedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "TransportRequest_queueSuspendedAt_idx"
  ON "TransportRequest"("queueSuspendedAt");

CREATE INDEX IF NOT EXISTS "QueueEntry_status_createdAt_idx"
  ON "QueueEntry"("status", "createdAt");

CREATE INDEX IF NOT EXISTS "QueueEntry_completedAt_idx"
  ON "QueueEntry"("completedAt");

CREATE INDEX IF NOT EXISTS "QueueOffer_status_notifiedAt_idx"
  ON "QueueOffer"("status", "notifiedAt");

-- Phase 08a: VehicleHistoryLog + additive Permit/Document timestamps + QueueEntry vehicle FK

DO $$ BEGIN
  CREATE TYPE "VehicleHistoryEventType" AS ENUM (
    'CREATED',
    'UPDATED',
    'STATUS_CHANGED',
    'SOFT_DELETED',
    'ALLOCATED',
    'REPLACED',
    'CONFIRMED',
    'CANCELLED',
    'REMOVED',
    'JOINED',
    'NOTIFIED',
    'CALLED',
    'PRELIMINARY_ACCEPTED',
    'PRELIMINARY_CONFIRMED',
    'FINAL_CONFIRMED',
    'READY_FOR_LOADING',
    'QUEUE_CANCELLED',
    'EXPIRED',
    'NO_RESPONSE',
    'COMPLETED',
    'CONVERTED_TO_COMPANY',
    'POSITION_CHANGED',
    'PERMIT_ISSUED',
    'PERMIT_ACTIVATED',
    'PERMIT_USED',
    'PERMIT_EXPIRED',
    'PERMIT_REVOKED',
    'DOCUMENT_PREPARED',
    'DOCUMENT_GENERATED',
    'DOCUMENT_PRINTED',
    'DOCUMENT_ISSUED',
    'DOCUMENT_IN_USE',
    'DOCUMENT_COMPLETED',
    'DOCUMENT_CANCELLED',
    'DOCUMENT_VOID',
    'DOCUMENT_VERIFIED',
    'TRIP_STARTED',
    'TRIP_IN_TRANSIT',
    'TRIP_ARRIVED',
    'TRIP_DELAYED',
    'TRIP_COMPLETED',
    'TRIP_FAILED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Permit" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "Permit" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3);

ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "preparedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "verificationCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "VehicleHistoryLog" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "plateNumberSnapshot" TEXT NOT NULL,
  "eventType" "VehicleHistoryEventType" NOT NULL,
  "eventTitle" TEXT NOT NULL,
  "eventDescription" TEXT,
  "referenceType" TEXT,
  "referenceId" TEXT,
  "transportRequestId" TEXT,
  "allocationId" TEXT,
  "queueEntryId" TEXT,
  "permitId" TEXT,
  "transportDocumentId" TEXT,
  "actorUserId" TEXT,
  "companyId" TEXT,
  "ownerTypeSnapshot" TEXT,
  "metadata" JSONB,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleHistoryLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_vehicleId_occurredAt_idx" ON "VehicleHistoryLog"("vehicleId", "occurredAt");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_plateNumberSnapshot_idx" ON "VehicleHistoryLog"("plateNumberSnapshot");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_eventType_idx" ON "VehicleHistoryLog"("eventType");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_referenceType_referenceId_idx" ON "VehicleHistoryLog"("referenceType", "referenceId");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_transportRequestId_idx" ON "VehicleHistoryLog"("transportRequestId");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_permitId_idx" ON "VehicleHistoryLog"("permitId");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_transportDocumentId_idx" ON "VehicleHistoryLog"("transportDocumentId");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_queueEntryId_idx" ON "VehicleHistoryLog"("queueEntryId");

DO $$ BEGIN
  ALTER TABLE "VehicleHistoryLog" ADD CONSTRAINT "VehicleHistoryLog_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VehicleHistoryLog" ADD CONSTRAINT "VehicleHistoryLog_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- QueueEntry: nullable vehicle FK + index (orphans stay null via SET NULL)
DO $$ BEGIN
  ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "QueueEntry_vehicleId_createdAt_idx" ON "QueueEntry"("vehicleId", "createdAt");

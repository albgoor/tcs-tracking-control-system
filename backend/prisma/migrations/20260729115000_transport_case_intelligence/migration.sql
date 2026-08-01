-- Phase 03: Transport Case Intelligence

-- Enums
CREATE TYPE "CasePriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE "CaseAttachmentType" AS ENUM ('COMMERCIAL_INVOICE', 'PACKING_LIST', 'CUSTOMS_DECLARATION', 'IMPORT_PERMIT', 'EXPORT_PERMIT', 'HAZARD_CERTIFICATE', 'PHOTO', 'OTHER');
CREATE TYPE "CaseAttachmentStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "CaseTimelineEventType" AS ENUM ('CREATED', 'UPDATED', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED', 'ATTACHMENT_UPLOADED', 'VEHICLE_ALLOCATED', 'QUEUE_ENTRY', 'PERMIT_ISSUED', 'DOCUMENT_GENERATED', 'TRIP_STARTED', 'TRIP_COMPLETED', 'NOTE');
CREATE TYPE "CaseApprovalActionType" AS ENUM ('SUBMIT', 'START_REVIEW', 'APPROVE', 'REJECT', 'RETURN', 'CANCEL');

-- Extend TransportRequestStatus safely
DO $$ BEGIN
  ALTER TYPE "TransportRequestStatus" ADD VALUE 'UNDER_REVIEW';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "TransportRequestStatus" ADD VALUE 'RETURNED_FOR_REVISION';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- TransportRequest extensions
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "caseNumber" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "priority" "CasePriority" NOT NULL DEFAULT 'NORMAL';
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "packagingType" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "hazardClassification" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "temperatureRequirement" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "specialHandlingInstructions" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "locationNotes" TEXT;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "requestedDeliveryDate" TIMESTAMP(3);
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "estimatedArrivalDate" TIMESTAMP(3);
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "recommendedVehicleCount" INTEGER;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "vehicleCountOverridden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "recommendedVehicleType" "VehicleType";
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "returnNote" TEXT;

-- Backfill case numbers from request numbers / sequence
WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt" ASC) AS rn,
         EXTRACT(YEAR FROM "createdAt")::INT AS yr
  FROM "TransportRequest"
  WHERE "caseNumber" IS NULL
)
UPDATE "TransportRequest" t
SET "caseNumber" = 'TC-' || numbered.yr || '-' || LPAD(numbered.rn::TEXT, 6, '0')
FROM numbered
WHERE t.id = numbered.id;

-- Ensure uniqueness for any remaining nulls (should be none)
UPDATE "TransportRequest"
SET "caseNumber" = 'TC-' || EXTRACT(YEAR FROM NOW())::INT || '-' || LPAD((ABS(HASHTEXT(id)) % 1000000)::TEXT, 6, '0')
WHERE "caseNumber" IS NULL;

ALTER TABLE "TransportRequest" ALTER COLUMN "caseNumber" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "TransportRequest_caseNumber_key" ON "TransportRequest"("caseNumber");
CREATE INDEX IF NOT EXISTS "TransportRequest_priority_idx" ON "TransportRequest"("priority");
CREATE INDEX IF NOT EXISTS "TransportRequest_caseNumber_idx" ON "TransportRequest"("caseNumber");
CREATE INDEX IF NOT EXISTS "TransportRequest_requestedDeliveryDate_idx" ON "TransportRequest"("requestedDeliveryDate");

-- Attachments
CREATE TABLE IF NOT EXISTS "TransportCaseAttachment" (
    "id" TEXT NOT NULL,
    "transportRequestId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "documentType" "CaseAttachmentType" NOT NULL,
    "status" "CaseAttachmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TransportCaseAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TransportCaseAttachment_transportRequestId_status_idx" ON "TransportCaseAttachment"("transportRequestId", "status");
CREATE INDEX IF NOT EXISTS "TransportCaseAttachment_fileId_idx" ON "TransportCaseAttachment"("fileId");

ALTER TABLE "TransportCaseAttachment"
  DROP CONSTRAINT IF EXISTS "TransportCaseAttachment_transportRequestId_fkey";
ALTER TABLE "TransportCaseAttachment"
  ADD CONSTRAINT "TransportCaseAttachment_transportRequestId_fkey"
  FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TransportCaseAttachment"
  DROP CONSTRAINT IF EXISTS "TransportCaseAttachment_fileId_fkey";
ALTER TABLE "TransportCaseAttachment"
  ADD CONSTRAINT "TransportCaseAttachment_fileId_fkey"
  FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TransportCaseAttachment"
  DROP CONSTRAINT IF EXISTS "TransportCaseAttachment_uploadedById_fkey";
ALTER TABLE "TransportCaseAttachment"
  ADD CONSTRAINT "TransportCaseAttachment_uploadedById_fkey"
  FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Timeline
CREATE TABLE IF NOT EXISTS "TransportCaseTimelineEvent" (
    "id" TEXT NOT NULL,
    "transportRequestId" TEXT NOT NULL,
    "eventType" "CaseTimelineEventType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "actorUserId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TransportCaseTimelineEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TransportCaseTimelineEvent_transportRequestId_createdAt_idx"
  ON "TransportCaseTimelineEvent"("transportRequestId", "createdAt");

ALTER TABLE "TransportCaseTimelineEvent"
  DROP CONSTRAINT IF EXISTS "TransportCaseTimelineEvent_transportRequestId_fkey";
ALTER TABLE "TransportCaseTimelineEvent"
  ADD CONSTRAINT "TransportCaseTimelineEvent_transportRequestId_fkey"
  FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TransportCaseTimelineEvent"
  DROP CONSTRAINT IF EXISTS "TransportCaseTimelineEvent_actorUserId_fkey";
ALTER TABLE "TransportCaseTimelineEvent"
  ADD CONSTRAINT "TransportCaseTimelineEvent_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Approval history
CREATE TABLE IF NOT EXISTS "TransportCaseApprovalAction" (
    "id" TEXT NOT NULL,
    "transportRequestId" TEXT NOT NULL,
    "action" "CaseApprovalActionType" NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "comment" TEXT,
    "reason" TEXT,
    "fromStatus" "TransportRequestStatus" NOT NULL,
    "toStatus" "TransportRequestStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TransportCaseApprovalAction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TransportCaseApprovalAction_transportRequestId_createdAt_idx"
  ON "TransportCaseApprovalAction"("transportRequestId", "createdAt");

ALTER TABLE "TransportCaseApprovalAction"
  DROP CONSTRAINT IF EXISTS "TransportCaseApprovalAction_transportRequestId_fkey";
ALTER TABLE "TransportCaseApprovalAction"
  ADD CONSTRAINT "TransportCaseApprovalAction_transportRequestId_fkey"
  FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TransportCaseApprovalAction"
  DROP CONSTRAINT IF EXISTS "TransportCaseApprovalAction_actorUserId_fkey";
ALTER TABLE "TransportCaseApprovalAction"
  ADD CONSTRAINT "TransportCaseApprovalAction_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed CREATED timeline events for existing requests
INSERT INTO "TransportCaseTimelineEvent" ("id", "transportRequestId", "eventType", "title", "body", "actorUserId", "metadata", "createdAt")
SELECT
  gen_random_uuid()::TEXT,
  t.id,
  'CREATED',
  'Case Created',
  'Transport case created',
  t."createdById",
  jsonb_build_object('requestNumber', t."requestNumber", 'caseNumber', t."caseNumber"),
  t."createdAt"
FROM "TransportRequest" t
WHERE NOT EXISTS (
  SELECT 1 FROM "TransportCaseTimelineEvent" e
  WHERE e."transportRequestId" = t.id AND e."eventType" = 'CREATED'
);

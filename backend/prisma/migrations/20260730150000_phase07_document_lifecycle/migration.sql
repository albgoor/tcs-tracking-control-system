-- Phase 07a: Transport Document lifecycle enums + columns (no backfill yet)

-- Document status enum
DO $$ BEGIN
  CREATE TYPE "TransportDocumentStatus" AS ENUM (
    'PREPARED', 'GENERATED', 'PRINTED', 'ISSUED', 'IN_USE',
    'COMPLETED', 'CANCELLED', 'EXPIRED', 'VOID'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DocumentPrintType" AS ENUM ('ORIGINAL', 'DUPLICATE', 'REPLACEMENT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DocumentTimelineEventType" AS ENUM (
    'PREPARED', 'GENERATED', 'PRINTED', 'ISSUED', 'SCANNED', 'VERIFIED',
    'IN_USE', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'VOIDED', 'NOTE'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_PREPARED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_PRINTED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_ISSUED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_IN_USE';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_COMPLETED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_CANCELLED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_EXPIRED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_VOIDED';
ALTER TYPE "CaseTimelineEventType" ADD VALUE IF NOT EXISTS 'DOCUMENT_VERIFIED';

-- Make slotId nullable for VOID release
ALTER TABLE "TransportDocument" ALTER COLUMN "slotId" DROP NOT NULL;

ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "status" "TransportDocumentStatus" NOT NULL DEFAULT 'PREPARED';
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "voidedSlotId" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "trailerId" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "driverUserId" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "companyId" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "cargoCategoryId" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "loadingLocation" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "unloadingLocation" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "estimatedDeparture" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "estimatedArrival" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "issuedById" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "qrCodeData" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "verificationHash" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "printCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "lastPrintedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "lastPrintedById" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "generatedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "printedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "officiallyIssuedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "inUseAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMP(3);
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "voidReason" TEXT;
ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "notes" TEXT;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_trailerId_fkey"
    FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_driverUserId_fkey"
    FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_cargoCategoryId_fkey"
    FOREIGN KEY ("cargoCategoryId") REFERENCES "CargoCategoryMaster"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_issuedById_fkey"
    FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocument" ADD CONSTRAINT "TransportDocument_lastPrintedById_fkey"
    FOREIGN KEY ("lastPrintedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "TransportDocument_status_idx" ON "TransportDocument"("status");
CREATE INDEX IF NOT EXISTS "TransportDocument_companyId_idx" ON "TransportDocument"("companyId");
CREATE INDEX IF NOT EXISTS "TransportDocument_vehicleId_idx" ON "TransportDocument"("vehicleId");
CREATE INDEX IF NOT EXISTS "TransportDocument_driverUserId_idx" ON "TransportDocument"("driverUserId");
CREATE INDEX IF NOT EXISTS "TransportDocument_issuedAt_idx" ON "TransportDocument"("issuedAt");
CREATE INDEX IF NOT EXISTS "TransportDocument_voidedSlotId_idx" ON "TransportDocument"("voidedSlotId");

CREATE TABLE IF NOT EXISTS "TransportDocumentPrintLog" (
  "id" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "printedById" TEXT,
  "printedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "printType" "DocumentPrintType" NOT NULL,
  "reason" TEXT,
  "printerLabel" TEXT,
  CONSTRAINT "TransportDocumentPrintLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TransportDocumentTimelineEvent" (
  "id" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "eventType" "DocumentTimelineEventType" NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "actorUserId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportDocumentTimelineEvent_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "TransportDocumentPrintLog" ADD CONSTRAINT "TransportDocumentPrintLog_documentId_fkey"
    FOREIGN KEY ("documentId") REFERENCES "TransportDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocumentPrintLog" ADD CONSTRAINT "TransportDocumentPrintLog_printedById_fkey"
    FOREIGN KEY ("printedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocumentTimelineEvent" ADD CONSTRAINT "TransportDocumentTimelineEvent_documentId_fkey"
    FOREIGN KEY ("documentId") REFERENCES "TransportDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TransportDocumentTimelineEvent" ADD CONSTRAINT "TransportDocumentTimelineEvent_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "TransportDocumentPrintLog_documentId_printedAt_idx"
  ON "TransportDocumentPrintLog"("documentId", "printedAt");
CREATE INDEX IF NOT EXISTS "TransportDocumentPrintLog_printedById_idx"
  ON "TransportDocumentPrintLog"("printedById");
CREATE INDEX IF NOT EXISTS "TransportDocumentTimelineEvent_documentId_createdAt_idx"
  ON "TransportDocumentTimelineEvent"("documentId", "createdAt");
CREATE INDEX IF NOT EXISTS "TransportDocumentTimelineEvent_eventType_idx"
  ON "TransportDocumentTimelineEvent"("eventType");

-- Phase 05: standing queues, offers, ready-for-loading, cancel tracking, 24h deadline

-- SlotStatus: READY_FOR_LOADING
ALTER TYPE "SlotStatus" ADD VALUE IF NOT EXISTS 'READY_FOR_LOADING';

-- QueueOfferStatus enum
DO $$ BEGIN
  CREATE TYPE "QueueOfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'SKIPPED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Vehicle standing queue + cancel counters
ALTER TABLE "Vehicle" ADD COLUMN IF NOT EXISTS "queuePositionAt" TIMESTAMP(3);
ALTER TABLE "Vehicle" ADD COLUMN IF NOT EXISTS "queueCancelCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Vehicle" ADD COLUMN IF NOT EXISTS "lastQueueCancelAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Vehicle_vehicleType_queuePositionAt_idx"
  ON "Vehicle"("vehicleType", "queuePositionAt");

-- TransportRequest offer deadline anchor
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "individualOffersOpenedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "TransportRequest_individualOffersOpenedAt_idx"
  ON "TransportRequest"("individualOffersOpenedAt");

-- Notification metadata
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "metadata" JSONB;

-- QueueOffer table
CREATE TABLE IF NOT EXISTS "QueueOffer" (
  "id" TEXT NOT NULL,
  "transportRequestId" TEXT NOT NULL,
  "slotId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "driverUserId" TEXT NOT NULL,
  "status" "QueueOfferStatus" NOT NULL DEFAULT 'PENDING',
  "notifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "respondedAt" TIMESTAMP(3),
  "notificationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "QueueOffer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "QueueOffer_status_expiresAt_idx" ON "QueueOffer"("status", "expiresAt");
CREATE INDEX IF NOT EXISTS "QueueOffer_transportRequestId_status_idx" ON "QueueOffer"("transportRequestId", "status");
CREATE INDEX IF NOT EXISTS "QueueOffer_vehicleId_status_idx" ON "QueueOffer"("vehicleId", "status");
CREATE INDEX IF NOT EXISTS "QueueOffer_driverUserId_status_idx" ON "QueueOffer"("driverUserId", "status");
CREATE INDEX IF NOT EXISTS "QueueOffer_slotId_status_idx" ON "QueueOffer"("slotId", "status");

DO $$ BEGIN
  ALTER TABLE "QueueOffer" ADD CONSTRAINT "QueueOffer_transportRequestId_fkey"
    FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "QueueOffer" ADD CONSTRAINT "QueueOffer_slotId_fkey"
    FOREIGN KEY ("slotId") REFERENCES "RequestVehicleSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "QueueOffer" ADD CONSTRAINT "QueueOffer_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "QueueOffer" ADD CONSTRAINT "QueueOffer_driverUserId_fkey"
    FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- VehicleQueueCancellation table
CREATE TABLE IF NOT EXISTS "VehicleQueueCancellation" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "transportRequestId" TEXT NOT NULL,
  "queueEntryId" TEXT,
  "preliminaryAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3) NOT NULL,
  "gapSeconds" INTEGER,
  "actorUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleQueueCancellation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "VehicleQueueCancellation_vehicleId_createdAt_idx"
  ON "VehicleQueueCancellation"("vehicleId", "createdAt");
CREATE INDEX IF NOT EXISTS "VehicleQueueCancellation_transportRequestId_createdAt_idx"
  ON "VehicleQueueCancellation"("transportRequestId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "VehicleQueueCancellation" ADD CONSTRAINT "VehicleQueueCancellation_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "VehicleQueueCancellation" ADD CONSTRAINT "VehicleQueueCancellation_transportRequestId_fkey"
    FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "VehicleQueueCancellation" ADD CONSTRAINT "VehicleQueueCancellation_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "RequestVehicleSlot_allocationSource_status_idx"
  ON "RequestVehicleSlot"("allocationSource", "status");

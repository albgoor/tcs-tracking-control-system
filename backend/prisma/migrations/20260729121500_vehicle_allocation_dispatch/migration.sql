-- Phase 04: Vehicle Allocation & Dispatch Engine

CREATE TYPE "CaseAllocationStatus" AS ENUM ('WAITING', 'PARTIALLY_ALLOCATED', 'FULLY_ALLOCATED', 'CONFIRMED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "AllocationLineStatus" AS ENUM ('WAITING', 'ASSIGNED', 'CONFIRMED', 'CANCELLED');

DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'ALLOCATION_STARTED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'VEHICLE_ASSIGNED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'TRAILER_ASSIGNED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'DRIVER_ASSIGNED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'ALLOCATION_UPDATED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'ALLOCATION_CONFIRMED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "CaseTimelineEventType" ADD VALUE 'ALLOCATION_CANCELLED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "licenseNumber" TEXT;
CREATE INDEX IF NOT EXISTS "User_licenseNumber_idx" ON "User"("licenseNumber");

ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "allocationStatus" "CaseAllocationStatus" NOT NULL DEFAULT 'WAITING';
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "readyForQueue" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "allocationConfirmedAt" TIMESTAMP(3);
ALTER TABLE "TransportRequest" ADD COLUMN IF NOT EXISTS "allocationConfirmedById" TEXT;

CREATE INDEX IF NOT EXISTS "TransportRequest_allocationStatus_idx" ON "TransportRequest"("allocationStatus");
CREATE INDEX IF NOT EXISTS "TransportRequest_readyForQueue_idx" ON "TransportRequest"("readyForQueue");

ALTER TABLE "TransportRequest" DROP CONSTRAINT IF EXISTS "TransportRequest_allocationConfirmedById_fkey";
ALTER TABLE "TransportRequest"
  ADD CONSTRAINT "TransportRequest_allocationConfirmedById_fkey"
  FOREIGN KEY ("allocationConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "VehicleAllocation" (
    "id" TEXT NOT NULL,
    "transportRequestId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "vehicleId" TEXT,
    "trailerId" TEXT,
    "driverUserId" TEXT,
    "capacityTons" DECIMAL(12,2),
    "status" "AllocationLineStatus" NOT NULL DEFAULT 'WAITING',
    "notes" TEXT,
    "allocatedAt" TIMESTAMP(3),
    "allocatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VehicleAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "VehicleAllocation_slotId_key" ON "VehicleAllocation"("slotId");
CREATE UNIQUE INDEX IF NOT EXISTS "VehicleAllocation_transportRequestId_lineIndex_key" ON "VehicleAllocation"("transportRequestId", "lineIndex");
CREATE INDEX IF NOT EXISTS "VehicleAllocation_transportRequestId_status_idx" ON "VehicleAllocation"("transportRequestId", "status");
CREATE INDEX IF NOT EXISTS "VehicleAllocation_vehicleId_idx" ON "VehicleAllocation"("vehicleId");
CREATE INDEX IF NOT EXISTS "VehicleAllocation_driverUserId_idx" ON "VehicleAllocation"("driverUserId");
CREATE INDEX IF NOT EXISTS "VehicleAllocation_trailerId_idx" ON "VehicleAllocation"("trailerId");

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_transportRequestId_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_transportRequestId_fkey"
  FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_slotId_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_slotId_fkey"
  FOREIGN KEY ("slotId") REFERENCES "RequestVehicleSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_vehicleId_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_vehicleId_fkey"
  FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_trailerId_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_trailerId_fkey"
  FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_driverUserId_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_driverUserId_fkey"
  FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocation" DROP CONSTRAINT IF EXISTS "VehicleAllocation_allocatedById_fkey";
ALTER TABLE "VehicleAllocation"
  ADD CONSTRAINT "VehicleAllocation_allocatedById_fkey"
  FOREIGN KEY ("allocatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "VehicleAllocationHistory" (
    "id" TEXT NOT NULL,
    "transportRequestId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "previousVehicleId" TEXT,
    "newVehicleId" TEXT,
    "previousTrailerId" TEXT,
    "newTrailerId" TEXT,
    "previousDriverId" TEXT,
    "newDriverId" TEXT,
    "reason" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VehicleAllocationHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "VehicleAllocationHistory_transportRequestId_createdAt_idx"
  ON "VehicleAllocationHistory"("transportRequestId", "createdAt");
CREATE INDEX IF NOT EXISTS "VehicleAllocationHistory_allocationId_createdAt_idx"
  ON "VehicleAllocationHistory"("allocationId", "createdAt");

ALTER TABLE "VehicleAllocationHistory" DROP CONSTRAINT IF EXISTS "VehicleAllocationHistory_transportRequestId_fkey";
ALTER TABLE "VehicleAllocationHistory"
  ADD CONSTRAINT "VehicleAllocationHistory_transportRequestId_fkey"
  FOREIGN KEY ("transportRequestId") REFERENCES "TransportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocationHistory" DROP CONSTRAINT IF EXISTS "VehicleAllocationHistory_allocationId_fkey";
ALTER TABLE "VehicleAllocationHistory"
  ADD CONSTRAINT "VehicleAllocationHistory_allocationId_fkey"
  FOREIGN KEY ("allocationId") REFERENCES "VehicleAllocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VehicleAllocationHistory" DROP CONSTRAINT IF EXISTS "VehicleAllocationHistory_actorUserId_fkey";
ALTER TABLE "VehicleAllocationHistory"
  ADD CONSTRAINT "VehicleAllocationHistory_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill allocation lines for existing COMPANY slots
INSERT INTO "VehicleAllocation" ("id", "transportRequestId", "slotId", "lineIndex", "vehicleId", "driverUserId", "status", "allocatedAt", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::TEXT,
  s."transportRequestId",
  s.id,
  s."slotIndex",
  s."vehicleId",
  s."driverUserId",
  CASE
    WHEN s."vehicleId" IS NOT NULL AND s."driverUserId" IS NOT NULL THEN 'ASSIGNED'::"AllocationLineStatus"
    WHEN s."vehicleId" IS NOT NULL THEN 'ASSIGNED'::"AllocationLineStatus"
    ELSE 'WAITING'::"AllocationLineStatus"
  END,
  CASE WHEN s."vehicleId" IS NOT NULL THEN s."updatedAt" ELSE NULL END,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "RequestVehicleSlot" s
WHERE s."allocationSource" = 'COMPANY'
  AND NOT EXISTS (SELECT 1 FROM "VehicleAllocation" a WHERE a."slotId" = s.id);

-- Backfill readyForQueue for in-flight approved cases that already have company vehicles assigned
UPDATE "TransportRequest" t
SET
  "readyForQueue" = true,
  "allocationStatus" = 'CONFIRMED'
WHERE t."deletedAt" IS NULL
  AND t.status IN ('APPROVED', 'ASSIGNED', 'LOADING', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED')
  AND EXISTS (
    SELECT 1 FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = t.id AND s."allocationSource" = 'COMPANY'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = t.id
      AND s."allocationSource" = 'COMPANY'
      AND s."vehicleId" IS NULL
      AND s.status = 'PENDING_ASSIGNMENT'
  );

-- Cases approved but waiting allocation stay WAITING / readyForQueue false
UPDATE "TransportRequest" t
SET "allocationStatus" = 'WAITING', "readyForQueue" = false
WHERE t."deletedAt" IS NULL
  AND t.status IN ('APPROVED', 'ASSIGNED')
  AND EXISTS (
    SELECT 1 FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = t.id
      AND s."allocationSource" = 'COMPANY'
      AND s."vehicleId" IS NULL
      AND s.status = 'PENDING_ASSIGNMENT'
  )
  AND t."allocationStatus" = 'WAITING';

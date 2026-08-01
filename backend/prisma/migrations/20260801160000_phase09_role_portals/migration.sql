-- Phase 09: LOGISTICS_OPERATOR role, driver fields, nullable case companyId, document license snapshot

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'LOGISTICS_OPERATOR';

DO $$ BEGIN
  CREATE TYPE "DriverStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "licenseExpiryDate" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "driverStatus" "DriverStatus";

CREATE INDEX IF NOT EXISTS "User_driverStatus_idx" ON "User"("driverStatus");

ALTER TABLE "TransportRequest" ALTER COLUMN "companyId" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "TransportRequest_createdById_idx" ON "TransportRequest"("createdById");

ALTER TABLE "TransportDocument" ADD COLUMN IF NOT EXISTS "licenseNumberSnapshot" TEXT;

-- Best-effort license snapshot from current driver when known
UPDATE "TransportDocument" d
SET "licenseNumberSnapshot" = u."licenseNumber"
FROM "User" u
WHERE d."driverUserId" = u."id"
  AND d."licenseNumberSnapshot" IS NULL
  AND u."licenseNumber" IS NOT NULL;

-- Seed DRIVER status for existing drivers/carriers when missing
UPDATE "User"
SET "driverStatus" = 'ACTIVE'
WHERE "role" IN ('DRIVER', 'INDIVIDUAL_CARRIER')
  AND "driverStatus" IS NULL
  AND "deletedAt" IS NULL;

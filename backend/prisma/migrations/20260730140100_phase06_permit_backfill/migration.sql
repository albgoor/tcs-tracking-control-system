-- Phase 06b: backfill legacy ACTIVE/COMPLETED permit rows into the new status machine

UPDATE "Permit"
SET
  "status" = 'USED',
  "usedAt" = COALESCE("usedAt", "updatedAt")
WHERE "status" = 'COMPLETED';

UPDATE "Permit" p
SET
  "status" = 'USED',
  "usedAt" = COALESCE(p."usedAt", p."updatedAt")
FROM "TransportRequest" tr
WHERE p."transportRequestId" = tr."id"
  AND p."status" = 'ACTIVE'
  AND tr."status" = 'COMPLETED';

UPDATE "Permit" p
SET
  "status" = 'CANCELLED',
  "cancelledAt" = COALESCE(p."cancelledAt", p."updatedAt")
FROM "TransportRequest" tr
WHERE p."transportRequestId" = tr."id"
  AND p."status" = 'ACTIVE'
  AND tr."status" = 'CANCELLED';

UPDATE "Permit"
SET "status" = 'EXPIRED'
WHERE "status" = 'ACTIVE'
  AND "expiryDate" < NOW();

UPDATE "Permit" p
SET
  "status" = 'ACTIVATED',
  "generatedAt" = COALESCE(p."generatedAt", p."createdAt"),
  "issuedAt" = COALESCE(p."issuedAt", p."updatedAt"),
  "activatedAt" = COALESCE(p."activatedAt", p."updatedAt")
WHERE p."status" = 'ACTIVE'
  AND EXISTS (
    SELECT 1 FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = p."transportRequestId"
      AND s."status" <> 'CANCELLED'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = p."transportRequestId"
      AND s."status" <> 'CANCELLED'
      AND s."status" NOT IN ('DOCUMENT_ISSUED', 'READY_FOR_LOADING')
  )
  AND (
    SELECT COUNT(*)::int FROM "RequestVehicleSlot" s
    WHERE s."transportRequestId" = p."transportRequestId"
      AND s."status" <> 'CANCELLED'
  ) = (
    SELECT COUNT(*)::int FROM "TransportDocument" d
    WHERE d."permitId" = p."id"
  );

UPDATE "Permit"
SET
  "status" = 'GENERATED',
  "generatedAt" = COALESCE("generatedAt", "createdAt")
WHERE "status" = 'ACTIVE';

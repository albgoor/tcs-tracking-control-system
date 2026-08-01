-- Phase 07b: backfill TransportDocument lifecycle fields

-- Promote docs whose permit is already officially issued
UPDATE "TransportDocument" d
SET
  "status" = 'GENERATED',
  "generatedAt" = COALESCE(d."generatedAt", d."issuedAt", d."createdAt")
FROM "Permit" p
WHERE d."permitId" = p."id"
  AND p."status" IN ('ISSUED', 'ACTIVATED', 'USED')
  AND d."status" = 'PREPARED';

-- Remaining stay PREPARED with generatedAt null
UPDATE "TransportDocument"
SET "status" = 'PREPARED'
WHERE "status" IS NULL OR "status" = 'PREPARED';

-- Fill company / locations / cargo category from case
UPDATE "TransportDocument" d
SET
  "companyId" = COALESCE(d."companyId", tr."companyId"),
  "cargoCategoryId" = COALESCE(d."cargoCategoryId", tr."cargoCategoryId"),
  "loadingLocation" = COALESCE(d."loadingLocation", tr."loadingLocation", d."origin"),
  "unloadingLocation" = COALESCE(d."unloadingLocation", tr."unloadingLocation", d."destination")
FROM "TransportRequest" tr
WHERE d."transportRequestId" = tr."id";

-- Fill driver from slot (active slot link)
UPDATE "TransportDocument" d
SET
  "driverUserId" = COALESCE(d."driverUserId", s."driverUserId"),
  "driverName" = COALESCE(
    d."driverName",
    (SELECT u."fullName" FROM "User" u WHERE u."id" = s."driverUserId")
  )
FROM "RequestVehicleSlot" s
WHERE d."slotId" = s."id";

-- Fill trailer from vehicle coupling
UPDATE "TransportDocument" d
SET "trailerId" = COALESCE(d."trailerId", t."id")
FROM "Trailer" t
WHERE t."vehicleId" = d."vehicleId"
  AND d."trailerId" IS NULL;

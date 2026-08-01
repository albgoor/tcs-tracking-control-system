-- Phase 3: Vehicle / Trailer / CargoCategory — data-preserving migration
-- Order: backfill & remap → create new structures → alter types → drop legacy columns

-- ---------------------------------------------------------------------------
-- 1. New enums (additive only)
-- ---------------------------------------------------------------------------

CREATE TYPE "TrailerType" AS ENUM ('TRAILER', 'SEMI_TRAILER');

CREATE TYPE "TrailerBodyType" AS ENUM ('FLATBED', 'CLOSED_BOX', 'REFRIGERATED', 'TANKER', 'CAR_CARRIER', 'DUMP');

CREATE TYPE "CargoCategory" AS ENUM ('GENERAL', 'FOOD', 'REFRIGERATED', 'LIQUID', 'FUEL', 'CHEMICAL', 'CONSTRUCTION', 'VEHICLES');

CREATE TYPE "VehicleType_new" AS ENUM ('TRACTOR_HEAD', 'TRUCK', 'FLATBED', 'TANKER', 'DUMP_TRUCK', 'REFRIGERATED');

-- ---------------------------------------------------------------------------
-- 2. Backfill Vehicle.manufactureYear before making it required
-- ---------------------------------------------------------------------------

UPDATE "Vehicle"
SET "manufactureYear" = 2000
WHERE "manufactureYear" IS NULL;

-- ---------------------------------------------------------------------------
-- 3. Create Trailer table and migrate trailerNumber data (preserve before drop)
-- ---------------------------------------------------------------------------

CREATE TABLE "Trailer" (
    "id" TEXT NOT NULL,
    "trailerNumber" TEXT NOT NULL,
    "trailerType" "TrailerType" NOT NULL,
    "bodyType" "TrailerBodyType" NOT NULL,
    "capacityTons" DECIMAL(12,2),
    "manufactureYear" INTEGER NOT NULL,
    "status" "VehicleStatus" NOT NULL DEFAULT 'ACTIVE',
    "vehicleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Trailer_pkey" PRIMARY KEY ("id")
);

-- Extract existing trailer numbers into Trailer rows linked 1:1 to Vehicle
INSERT INTO "Trailer" (
    "id",
    "trailerNumber",
    "trailerType",
    "bodyType",
    "capacityTons",
    "manufactureYear",
    "status",
    "vehicleId",
    "createdAt",
    "updatedAt",
    "deletedAt"
)
SELECT
    gen_random_uuid()::text,
    v."trailerNumber",
    'TRAILER'::"TrailerType",
    'FLATBED'::"TrailerBodyType",
    v."capacityTons",
    v."manufactureYear",
    v."status",
    v."id",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    v."deletedAt"
FROM "Vehicle" v
WHERE v."trailerNumber" IS NOT NULL
  AND BTRIM(v."trailerNumber") <> '';

CREATE UNIQUE INDEX "Trailer_trailerNumber_key" ON "Trailer"("trailerNumber");
CREATE UNIQUE INDEX "Trailer_vehicleId_key" ON "Trailer"("vehicleId");
CREATE INDEX "Trailer_vehicleId_idx" ON "Trailer"("vehicleId");

ALTER TABLE "Trailer"
ADD CONSTRAINT "Trailer_vehicleId_fkey"
FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 4. Drop legacy trailerNumber after data was copied
-- ---------------------------------------------------------------------------

ALTER TABLE "Vehicle" DROP COLUMN "trailerNumber";

-- ---------------------------------------------------------------------------
-- 5. Remap VehicleType on Vehicle and TransportRequest (preserves FKs / IDs)
--    TRAILER / SIDE_LOADER / OTHER → TRUCK; keep FLATBED / TANKER / DUMP_TRUCK
-- ---------------------------------------------------------------------------

ALTER TABLE "Vehicle"
ALTER COLUMN "vehicleType" TYPE "VehicleType_new"
USING (
  CASE "vehicleType"::text
    WHEN 'DUMP_TRUCK' THEN 'DUMP_TRUCK'
    WHEN 'FLATBED' THEN 'FLATBED'
    WHEN 'TANKER' THEN 'TANKER'
    WHEN 'TRAILER' THEN 'TRUCK'
    WHEN 'SIDE_LOADER' THEN 'TRUCK'
    WHEN 'OTHER' THEN 'TRUCK'
    ELSE 'TRUCK'
  END::"VehicleType_new"
);

ALTER TABLE "TransportRequest"
ALTER COLUMN "vehicleType" TYPE "VehicleType_new"
USING (
  CASE "vehicleType"::text
    WHEN 'DUMP_TRUCK' THEN 'DUMP_TRUCK'
    WHEN 'FLATBED' THEN 'FLATBED'
    WHEN 'TANKER' THEN 'TANKER'
    WHEN 'TRAILER' THEN 'TRUCK'
    WHEN 'SIDE_LOADER' THEN 'TRUCK'
    WHEN 'OTHER' THEN 'TRUCK'
    ELSE 'TRUCK'
  END::"VehicleType_new"
);

DROP TYPE "VehicleType";
ALTER TYPE "VehicleType_new" RENAME TO "VehicleType";

-- ---------------------------------------------------------------------------
-- 6. Convert TransportRequest.cargoCategory text → CargoCategory enum
--    Known enum labels map 1:1; unknown / free-text → GENERAL
-- ---------------------------------------------------------------------------

ALTER TABLE "TransportRequest"
ALTER COLUMN "cargoCategory" TYPE "CargoCategory"
USING (
  CASE UPPER(BTRIM("cargoCategory"))
    WHEN 'GENERAL' THEN 'GENERAL'
    WHEN 'FOOD' THEN 'FOOD'
    WHEN 'REFRIGERATED' THEN 'REFRIGERATED'
    WHEN 'LIQUID' THEN 'LIQUID'
    WHEN 'FUEL' THEN 'FUEL'
    WHEN 'CHEMICAL' THEN 'CHEMICAL'
    WHEN 'CONSTRUCTION' THEN 'CONSTRUCTION'
    WHEN 'VEHICLES' THEN 'VEHICLES'
    ELSE 'GENERAL'
  END::"CargoCategory"
);

-- ---------------------------------------------------------------------------
-- 7. Enforce required manufactureYear (NULLs already backfilled)
-- ---------------------------------------------------------------------------

ALTER TABLE "Vehicle"
ALTER COLUMN "manufactureYear" SET NOT NULL;

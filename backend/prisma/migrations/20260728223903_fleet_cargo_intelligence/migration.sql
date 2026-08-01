-- Fleet & Cargo Intelligence — data-preserving migration

-- ---------------------------------------------------------------------------
-- 1. TrailerBodyType: add CONTAINER_CHASSIS
-- ---------------------------------------------------------------------------
ALTER TYPE "TrailerBodyType" ADD VALUE IF NOT EXISTS 'CONTAINER_CHASSIS';

-- ---------------------------------------------------------------------------
-- 2. Vehicle capability columns
-- ---------------------------------------------------------------------------
ALTER TABLE "Vehicle"
  ADD COLUMN IF NOT EXISTS "supportsTrailer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "supportsSemiTrailer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "maxGrossWeightTons" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "maxCargoWeightTons" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "hazardousCargoAllowed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "liquidCargoAllowed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "refrigeratedCargoAllowed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "oversizedCargoAllowed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "businessNotes" TEXT;

-- Backfill capability defaults from vehicleType
UPDATE "Vehicle" SET
  "supportsTrailer" = CASE WHEN "vehicleType"::text IN ('TRACTOR_HEAD', 'TRUCK') THEN true ELSE false END,
  "supportsSemiTrailer" = CASE WHEN "vehicleType"::text = 'TRACTOR_HEAD' THEN true ELSE false END,
  "liquidCargoAllowed" = CASE WHEN "vehicleType"::text = 'TANKER' THEN true ELSE false END,
  "refrigeratedCargoAllowed" = CASE WHEN "vehicleType"::text = 'REFRIGERATED' THEN true ELSE false END,
  "oversizedCargoAllowed" = CASE WHEN "vehicleType"::text = 'FLATBED' THEN true ELSE false END,
  "maxCargoWeightTons" = COALESCE("maxCargoWeightTons", "capacityTons");

-- ---------------------------------------------------------------------------
-- 3. Cargo category master
-- ---------------------------------------------------------------------------
CREATE TABLE "CargoCategoryMaster" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CargoCategoryMaster_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CargoCategoryMaster_code_key" ON "CargoCategoryMaster"("code");
CREATE INDEX "CargoCategoryMaster_isActive_idx" ON "CargoCategoryMaster"("isActive");

CREATE TABLE "CargoCompatibilityRule" (
    "id" TEXT NOT NULL,
    "cargoCategoryId" TEXT NOT NULL,
    "allowedVehicleTypes" JSONB NOT NULL,
    "allowedTrailerBodyTypes" JSONB NOT NULL,
    "requireHazardous" BOOLEAN NOT NULL DEFAULT false,
    "requireLiquid" BOOLEAN NOT NULL DEFAULT false,
    "requireRefrigerated" BOOLEAN NOT NULL DEFAULT false,
    "requireOversized" BOOLEAN NOT NULL DEFAULT false,
    "requireTrailerBody" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CargoCompatibilityRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CargoCompatibilityRule_cargoCategoryId_key" ON "CargoCompatibilityRule"("cargoCategoryId");
CREATE INDEX "CargoCompatibilityRule_isActive_idx" ON "CargoCompatibilityRule"("isActive");

ALTER TABLE "CargoCompatibilityRule"
ADD CONSTRAINT "CargoCompatibilityRule_cargoCategoryId_fkey"
FOREIGN KEY ("cargoCategoryId") REFERENCES "CargoCategoryMaster"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed cargo categories (stable UUIDs for remap)
INSERT INTO "CargoCategoryMaster" ("id", "code", "nameEn", "nameAr", "description", "isActive", "createdAt", "updatedAt") VALUES
('c1000000-0000-4000-8000-000000000001', 'GENERAL_CARGO', 'General Cargo', 'بضائع عامة', 'General mixed cargo', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000002', 'CONSTRUCTION_MATERIALS', 'Construction Materials', 'مواد بناء', 'General construction materials', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000003', 'CEMENT', 'Cement', 'إسمنت', 'Bulk or bagged cement', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000004', 'STEEL', 'Steel', 'حديد وصلب', 'Steel products', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000005', 'SAND', 'Sand', 'رمل', 'Sand and aggregates', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000006', 'GRAVEL', 'Gravel', 'حصى', 'Gravel and crushed stone', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000007', 'FUEL', 'Fuel', 'وقود', 'Liquid fuel products', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000008', 'PETROLEUM', 'Petroleum', 'نفط ومشتقاته', 'Petroleum products', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000009', 'CHEMICALS', 'Chemicals', 'كيماويات', 'Industrial chemicals', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000a', 'LPG', 'LPG', 'غاز البترول المسال', 'Liquefied petroleum gas', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000b', 'WATER', 'Water', 'مياه', 'Potable or industrial water', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000c', 'FOOD', 'Food', 'مواد غذائية', 'Non-refrigerated food products', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000d', 'REFRIGERATED_FOOD', 'Refrigerated Food', 'مواد غذائية مبردة', 'Temperature-controlled food', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000e', 'AGRICULTURAL_PRODUCTS', 'Agricultural Products', 'منتجات زراعية', 'Farm produce', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-00000000000f', 'VEHICLES', 'Vehicles', 'مركبات', 'Cars and light vehicles', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000010', 'HEAVY_EQUIPMENT', 'Heavy Equipment', 'معدات ثقيلة', 'Construction and industrial equipment', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000011', 'CONTAINERS', 'Containers', 'حاويات', 'ISO containers', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000012', 'INDUSTRIAL_EQUIPMENT', 'Industrial Equipment', 'معدات صناعية', 'Industrial machinery', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000013', 'HAZARDOUS_MATERIALS', 'Hazardous Materials', 'مواد خطرة', 'Approved hazardous cargo', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000014', 'OVERSIZED_CARGO', 'Oversized Cargo', 'حمولة كبيرة الحجم', 'Oversize / abnormal loads', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('c1000000-0000-4000-8000-000000000015', 'OTHER', 'Other', 'أخرى', 'Uncategorized cargo', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Compatibility rules (one per category)
INSERT INTO "CargoCompatibilityRule" ("id", "cargoCategoryId", "allowedVehicleTypes", "allowedTrailerBodyTypes", "requireHazardous", "requireLiquid", "requireRefrigerated", "requireOversized", "requireTrailerBody", "isActive", "createdAt", "updatedAt") VALUES
('r1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', '["TRACTOR_HEAD","TRUCK","FLATBED","DUMP_TRUCK","REFRIGERATED","TANKER"]', '["FLATBED","CLOSED_BOX","DUMP","REFRIGERATED","TANKER","CAR_CARRIER","CONTAINER_CHASSIS"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000002', '["TRACTOR_HEAD","TRUCK","FLATBED","DUMP_TRUCK"]', '["FLATBED","DUMP","CLOSED_BOX"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000003', '["TRUCK","DUMP_TRUCK","FLATBED","TRACTOR_HEAD"]', '["DUMP","CLOSED_BOX","FLATBED"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000004', '["TRACTOR_HEAD","TRUCK","FLATBED"]', '["FLATBED","CLOSED_BOX"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000005', 'c1000000-0000-4000-8000-000000000005', '["DUMP_TRUCK","TRUCK","TRACTOR_HEAD"]', '["DUMP"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000006', 'c1000000-0000-4000-8000-000000000006', '["DUMP_TRUCK","TRUCK","TRACTOR_HEAD"]', '["DUMP"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000007', 'c1000000-0000-4000-8000-000000000007', '["TANKER","TRACTOR_HEAD"]', '["TANKER"]', false, true, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000008', 'c1000000-0000-4000-8000-000000000008', '["TANKER","TRACTOR_HEAD"]', '["TANKER"]', true, true, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000009', 'c1000000-0000-4000-8000-000000000009', '["TANKER","TRACTOR_HEAD","TRUCK"]', '["TANKER","CLOSED_BOX"]', true, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000a', 'c1000000-0000-4000-8000-00000000000a', '["TANKER","TRACTOR_HEAD"]', '["TANKER"]', true, true, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000b', 'c1000000-0000-4000-8000-00000000000b', '["TANKER","TRACTOR_HEAD","TRUCK"]', '["TANKER"]', false, true, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000c', 'c1000000-0000-4000-8000-00000000000c', '["TRUCK","TRACTOR_HEAD","REFRIGERATED","FLATBED"]', '["CLOSED_BOX","REFRIGERATED","FLATBED"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000d', 'c1000000-0000-4000-8000-00000000000d', '["REFRIGERATED","TRACTOR_HEAD"]', '["REFRIGERATED"]', false, false, true, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000e', '["TRUCK","TRACTOR_HEAD","FLATBED","DUMP_TRUCK"]', '["FLATBED","CLOSED_BOX","DUMP"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-00000000000f', 'c1000000-0000-4000-8000-00000000000f', '["TRACTOR_HEAD","TRUCK"]', '["CAR_CARRIER"]', false, false, false, false, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000010', 'c1000000-0000-4000-8000-000000000010', '["FLATBED","TRACTOR_HEAD"]', '["FLATBED"]', false, false, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000011', 'c1000000-0000-4000-8000-000000000011', '["TRACTOR_HEAD"]', '["CONTAINER_CHASSIS"]', false, false, false, false, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000012', 'c1000000-0000-4000-8000-000000000012', '["FLATBED","TRACTOR_HEAD","TRUCK"]', '["FLATBED","CLOSED_BOX"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000013', 'c1000000-0000-4000-8000-000000000013', '["TANKER","TRACTOR_HEAD","TRUCK"]', '["TANKER","CLOSED_BOX"]', true, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000014', 'c1000000-0000-4000-8000-000000000014', '["FLATBED","TRACTOR_HEAD"]', '["FLATBED"]', false, false, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('r1000000-0000-4000-8000-000000000015', 'c1000000-0000-4000-8000-000000000015', '["TRACTOR_HEAD","TRUCK","FLATBED","DUMP_TRUCK","REFRIGERATED","TANKER"]', '["FLATBED","CLOSED_BOX","DUMP","REFRIGERATED","TANKER","CAR_CARRIER","CONTAINER_CHASSIS"]', false, false, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ---------------------------------------------------------------------------
-- 4. TransportRequest: enum cargoCategory → cargoCategoryId FK
-- ---------------------------------------------------------------------------
ALTER TABLE "TransportRequest" ADD COLUMN "cargoCategoryId" TEXT;

UPDATE "TransportRequest" SET "cargoCategoryId" = CASE "cargoCategory"::text
  WHEN 'GENERAL' THEN 'c1000000-0000-4000-8000-000000000001'
  WHEN 'FOOD' THEN 'c1000000-0000-4000-8000-00000000000c'
  WHEN 'REFRIGERATED' THEN 'c1000000-0000-4000-8000-00000000000d'
  WHEN 'LIQUID' THEN 'c1000000-0000-4000-8000-00000000000b'
  WHEN 'FUEL' THEN 'c1000000-0000-4000-8000-000000000007'
  WHEN 'CHEMICAL' THEN 'c1000000-0000-4000-8000-000000000009'
  WHEN 'CONSTRUCTION' THEN 'c1000000-0000-4000-8000-000000000002'
  WHEN 'VEHICLES' THEN 'c1000000-0000-4000-8000-00000000000f'
  ELSE 'c1000000-0000-4000-8000-000000000001'
END;

ALTER TABLE "TransportRequest" ALTER COLUMN "cargoCategoryId" SET NOT NULL;

ALTER TABLE "TransportRequest"
ADD CONSTRAINT "TransportRequest_cargoCategoryId_fkey"
FOREIGN KEY ("cargoCategoryId") REFERENCES "CargoCategoryMaster"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "TransportRequest_cargoCategoryId_idx" ON "TransportRequest"("cargoCategoryId");

ALTER TABLE "TransportRequest" DROP COLUMN "cargoCategory";

DROP TYPE IF EXISTS "CargoCategory";

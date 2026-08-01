-- Carrier naming / RBAC: add INDIVIDUAL_CARRIER, rename QUEUE → INDIVIDUAL.
-- NOTE: Do not use COMMIT/BEGIN splits inside Prisma migrations; they break
-- Prisma's transactional migration wrapper. Enum ADD VALUE is applied first,
-- then data updates and RENAME VALUE in the same migration transaction
-- (PostgreSQL 15+ allows using newly added enum values in the same txn).

-- 1. Add Role.INDIVIDUAL_CARRIER
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'INDIVIDUAL_CARRIER';

-- 2. Migrate owner-operators: DRIVER with no company → INDIVIDUAL_CARRIER
UPDATE "User"
SET role = 'INDIVIDUAL_CARRIER'
WHERE role = 'DRIVER'
  AND "companyId" IS NULL
  AND "deletedAt" IS NULL;

-- 3. Rename AllocationSource.QUEUE → INDIVIDUAL (preserves existing slot rows)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    WHERE t.typname = 'AllocationSource'
      AND e.enumlabel = 'QUEUE'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    WHERE t.typname = 'AllocationSource'
      AND e.enumlabel = 'INDIVIDUAL'
  ) THEN
    ALTER TYPE "AllocationSource" RENAME VALUE 'QUEUE' TO 'INDIVIDUAL';
  END IF;
END $$;

-- 4. Rename system config key
UPDATE "SystemConfig"
SET key = 'ALLOCATION_INDIVIDUAL_RATIO'
WHERE key = 'ALLOCATION_QUEUE_RATIO';

-- 5. Consistency preflight: fail migration if role/company rules are violated
DO $$
DECLARE
  bad_individual integer;
  bad_driver integer;
BEGIN
  SELECT COUNT(*) INTO bad_individual
  FROM "User"
  WHERE role = 'INDIVIDUAL_CARRIER'
    AND "companyId" IS NOT NULL
    AND "deletedAt" IS NULL;

  IF bad_individual > 0 THEN
    RAISE EXCEPTION
      'Migration aborted: % INDIVIDUAL_CARRIER user(s) still have companyId',
      bad_individual;
  END IF;

  SELECT COUNT(*) INTO bad_driver
  FROM "User"
  WHERE role = 'DRIVER'
    AND "companyId" IS NULL
    AND "deletedAt" IS NULL;

  IF bad_driver > 0 THEN
    RAISE EXCEPTION
      'Migration aborted: % DRIVER user(s) still have null companyId (expected company-employed)',
      bad_driver;
  END IF;
END $$;

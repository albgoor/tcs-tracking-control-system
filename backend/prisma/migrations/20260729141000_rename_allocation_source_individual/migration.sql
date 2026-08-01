-- Correct AllocationSource rename if prior migration left QUEUE in place.
-- Safe to re-run: only renames when QUEUE still exists.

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

-- Ensure config key rename is applied
UPDATE "SystemConfig"
SET key = 'ALLOCATION_INDIVIDUAL_RATIO'
WHERE key = 'ALLOCATION_QUEUE_RATIO';

-- Ensure owner-operators are classified (idempotent)
UPDATE "User"
SET role = 'INDIVIDUAL_CARRIER'
WHERE role = 'DRIVER'
  AND "companyId" IS NULL
  AND "deletedAt" IS NULL;

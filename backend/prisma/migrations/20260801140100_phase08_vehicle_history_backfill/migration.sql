-- Phase 08b: backfill preparedAt; best-effort VehicleHistoryLog seed (incomplete historical coverage)

UPDATE "TransportDocument"
SET "preparedAt" = COALESCE("preparedAt", "createdAt")
WHERE "preparedAt" IS NULL;

-- Seed CREATED-like document events from existing docs (best-effort; do not invent false permit completedAt)
INSERT INTO "VehicleHistoryLog" (
  "id", "vehicleId", "plateNumberSnapshot", "eventType", "eventTitle", "eventDescription",
  "referenceType", "referenceId", "transportRequestId", "permitId", "transportDocumentId",
  "companyId", "ownerTypeSnapshot", "metadata", "occurredAt", "createdAt"
)
SELECT
  gen_random_uuid()::text,
  d."vehicleId",
  COALESCE(v."plateNumber", 'UNKNOWN'),
  CASE
    WHEN d."status" = 'PREPARED' THEN 'DOCUMENT_PREPARED'::"VehicleHistoryEventType"
    ELSE 'DOCUMENT_GENERATED'::"VehicleHistoryEventType"
  END,
  CASE
    WHEN d."status" = 'PREPARED' THEN 'Document prepared'
    ELSE 'Document generated'
  END,
  'Best-effort historical seed from TransportDocument',
  'TransportDocument',
  d."id",
  d."transportRequestId",
  d."permitId",
  d."id",
  d."companyId",
  CASE WHEN v."companyId" IS NOT NULL THEN 'COMPANY' WHEN v."ownerUserId" IS NOT NULL THEN 'INDIVIDUAL' ELSE NULL END,
  jsonb_build_object('seeded', true, 'documentStatus', d."status"::text),
  COALESCE(d."preparedAt", d."generatedAt", d."createdAt"),
  NOW()
FROM "TransportDocument" d
JOIN "Vehicle" v ON v."id" = d."vehicleId"
WHERE NOT EXISTS (
  SELECT 1 FROM "VehicleHistoryLog" h
  WHERE h."transportDocumentId" = d."id"
    AND h."eventType" IN ('DOCUMENT_PREPARED', 'DOCUMENT_GENERATED')
);

-- Seed queue cancellations
INSERT INTO "VehicleHistoryLog" (
  "id", "vehicleId", "plateNumberSnapshot", "eventType", "eventTitle", "eventDescription",
  "referenceType", "referenceId", "actorUserId", "companyId", "ownerTypeSnapshot",
  "metadata", "occurredAt", "createdAt"
)
SELECT
  gen_random_uuid()::text,
  c."vehicleId",
  COALESCE(v."plateNumber", 'UNKNOWN'),
  'QUEUE_CANCELLED'::"VehicleHistoryEventType",
  'Queue cancellation',
  'Historical queue cancellation',
  'VehicleQueueCancellation',
  c."id",
  c."actorUserId",
  v."companyId",
  CASE WHEN v."companyId" IS NOT NULL THEN 'COMPANY' WHEN v."ownerUserId" IS NOT NULL THEN 'INDIVIDUAL' ELSE NULL END,
  jsonb_build_object('seeded', true, 'transportRequestId', c."transportRequestId"),
  COALESCE(c."cancelledAt", c."createdAt"),
  NOW()
FROM "VehicleQueueCancellation" c
JOIN "Vehicle" v ON v."id" = c."vehicleId"
WHERE NOT EXISTS (
  SELECT 1 FROM "VehicleHistoryLog" h
  WHERE h."referenceType" = 'VehicleQueueCancellation' AND h."referenceId" = c."id"
);

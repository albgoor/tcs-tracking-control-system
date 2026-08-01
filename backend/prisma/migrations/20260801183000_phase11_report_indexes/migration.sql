-- Phase 11: selective report query indexes
CREATE INDEX IF NOT EXISTS "TransportRequest_companyId_status_createdAt_idx" ON "TransportRequest"("companyId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Permit_issuedAt_idx" ON "Permit"("issuedAt");
CREATE INDEX IF NOT EXISTS "Permit_status_issuedAt_idx" ON "Permit"("status", "issuedAt");
CREATE INDEX IF NOT EXISTS "VehicleAllocation_allocatedAt_idx" ON "VehicleAllocation"("allocatedAt");
CREATE INDEX IF NOT EXISTS "QueueEntry_cancelledAt_idx" ON "QueueEntry"("cancelledAt");
CREATE INDEX IF NOT EXISTS "QueueEntry_expiredAt_idx" ON "QueueEntry"("expiredAt");
CREATE INDEX IF NOT EXISTS "TransportDocument_createdAt_idx" ON "TransportDocument"("createdAt");
CREATE INDEX IF NOT EXISTS "TransportDocument_printedAt_idx" ON "TransportDocument"("printedAt");
CREATE INDEX IF NOT EXISTS "TransportDocument_companyId_officiallyIssuedAt_idx" ON "TransportDocument"("companyId", "officiallyIssuedAt");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_occurredAt_idx" ON "VehicleHistoryLog"("occurredAt");
CREATE INDEX IF NOT EXISTS "VehicleHistoryLog_companyId_occurredAt_idx" ON "VehicleHistoryLog"("companyId", "occurredAt");

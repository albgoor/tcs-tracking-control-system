-- Add DOCUMENT_ISSUED to QueueEntryStatus so finalConfirm can write the
-- real mid-lifecycle state when a TransportDocument is generated.
ALTER TYPE "QueueEntryStatus" ADD VALUE IF NOT EXISTS 'DOCUMENT_ISSUED';

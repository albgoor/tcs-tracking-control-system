import { Module } from '@nestjs/common';
import { TransportDocumentsController } from './transport-documents.controller';
import { TransportDocumentsService } from './transport-documents.service';
import { DocumentValidationService } from './document-validation.service';
import { DocumentLifecycleService } from './document-lifecycle.service';
import { DocumentQrService } from './document-qr.service';
import { DocumentPrintService } from './document-print.service';
import { DocumentPdfService } from './document-pdf.service';
import { DocumentTimelineService } from './document-timeline.service';
import { DocumentJobsService } from './document-jobs.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { VehicleHistoryModule } from '../vehicle-history/vehicle-history.module';

@Module({
  imports: [AuditModule, NotificationsModule, VehicleHistoryModule],
  controllers: [TransportDocumentsController],
  providers: [
    TransportDocumentsService,
    DocumentValidationService,
    DocumentLifecycleService,
    DocumentQrService,
    DocumentPrintService,
    DocumentPdfService,
    DocumentTimelineService,
    DocumentJobsService,
    TransportCaseTimelineService,
  ],
  exports: [
    DocumentLifecycleService,
    DocumentValidationService,
    TransportDocumentsService,
  ],
})
export class TransportDocumentsModule {}

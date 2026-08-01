import { Module, forwardRef } from '@nestjs/common';
import { PermitsController } from './permits.controller';
import { PermitsService } from './permits.service';
import { PermitValidationService } from './permit-validation.service';
import { PermitQrService } from './permit-qr.service';
import { PermitPrintService } from './permit-print.service';
import { PermitJobsService } from './permit-jobs.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { TransportDocumentsModule } from '../transport-documents/transport-documents.module';
import { VehicleHistoryModule } from '../vehicle-history/vehicle-history.module';

@Module({
  imports: [
    AuditModule,
    NotificationsModule,
    VehicleHistoryModule,
    forwardRef(() => TransportDocumentsModule),
  ],
  controllers: [PermitsController],
  providers: [
    PermitsService,
    PermitValidationService,
    PermitQrService,
    PermitPrintService,
    PermitJobsService,
    TransportCaseTimelineService,
  ],
  exports: [PermitValidationService, PermitsService, PermitQrService],
})
export class PermitsModule {}

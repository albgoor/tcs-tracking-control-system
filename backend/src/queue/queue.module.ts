import { Module, forwardRef } from '@nestjs/common';
import { QueueService } from './queue.service';
import { QueueController } from './queue.controller';
import { QueueOpsController } from './queue-ops.controller';
import { QueueOfferService } from './queue-offer.service';
import { QueueConfigService } from './queue-config.service';
import { QueueJobsService } from './queue-jobs.service';
import { QueueOpsQueryService } from './queue-ops-query.service';
import { QueueOpsAdminService } from './queue-ops-admin.service';
import { QueueTimelineService } from './queue-timeline.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { PermitsModule } from '../permits/permits.module';
import { TransportDocumentsModule } from '../transport-documents/transport-documents.module';
import { VehicleHistoryModule } from '../vehicle-history/vehicle-history.module';

@Module({
  imports: [
    AuditModule,
    NotificationsModule,
    VehicleHistoryModule,
    forwardRef(() => PermitsModule),
    forwardRef(() => TransportDocumentsModule),
  ],
  controllers: [QueueController, QueueOpsController],
  providers: [
    QueueService,
    QueueOfferService,
    QueueConfigService,
    QueueJobsService,
    QueueOpsQueryService,
    QueueOpsAdminService,
    QueueTimelineService,
    TransportCaseTimelineService,
  ],
  exports: [QueueService, QueueOfferService],
})
export class QueueModule {}

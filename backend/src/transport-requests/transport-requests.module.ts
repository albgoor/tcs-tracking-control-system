import { Module } from '@nestjs/common';
import { TransportRequestsService } from './transport-requests.service';
import { TransportRequestsController } from './transport-requests.controller';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransportCaseValidationService } from './transport-case-validation.service';
import { TransportCaseCapacityService } from './transport-case-capacity.service';
import { TransportCaseTimelineService } from './transport-case-timeline.service';
import { TransportCaseApprovalService } from './transport-case-approval.service';

@Module({
  imports: [AuditModule, NotificationsModule],
  controllers: [TransportRequestsController],
  providers: [
    TransportRequestsService,
    TransportCaseValidationService,
    TransportCaseCapacityService,
    TransportCaseTimelineService,
    TransportCaseApprovalService,
  ],
  exports: [TransportRequestsService],
})
export class TransportRequestsModule {}

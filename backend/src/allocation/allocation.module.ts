import { Module, forwardRef } from '@nestjs/common';
import { AllocationController } from './allocation.controller';
import { AllocationService } from './allocation.service';
import { AllocationValidationService } from './allocation-validation.service';
import { AllocationRecommendationService } from './allocation-recommendation.service';
import { AllocationCapacityService } from './allocation-capacity.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { TransportCaseCapacityService } from '../transport-requests/transport-case-capacity.service';
import { QueueModule } from '../queue/queue.module';
import { PermitsModule } from '../permits/permits.module';
import { VehicleHistoryModule } from '../vehicle-history/vehicle-history.module';

@Module({
  imports: [
    AuditModule,
    NotificationsModule,
    VehicleHistoryModule,
    forwardRef(() => QueueModule),
    forwardRef(() => PermitsModule),
  ],
  controllers: [AllocationController],
  providers: [
    AllocationService,
    AllocationValidationService,
    AllocationRecommendationService,
    AllocationCapacityService,
    TransportCaseTimelineService,
    TransportCaseCapacityService,
  ],
  exports: [AllocationService, AllocationValidationService],
})
export class AllocationModule {}

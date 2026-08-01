import { Module, forwardRef } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { VehiclesController } from './vehicles.controller';
import { AuditModule } from '../audit/audit.module';
import { QueueModule } from '../queue/queue.module';
import { VehicleHistoryModule } from '../vehicle-history/vehicle-history.module';

@Module({
  imports: [
    AuditModule,
    VehicleHistoryModule,
    forwardRef(() => QueueModule),
  ],
  controllers: [VehiclesController],
  providers: [VehiclesService],
  exports: [VehiclesService],
})
export class VehiclesModule {}

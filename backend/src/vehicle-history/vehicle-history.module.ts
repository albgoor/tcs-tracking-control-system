import { Module } from '@nestjs/common';
import { VehicleHistoryService } from './vehicle-history.service';

@Module({
  providers: [VehicleHistoryService],
  exports: [VehicleHistoryService],
})
export class VehicleHistoryModule {}

import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { DashboardOperationsService } from './dashboard-operations.service';

@Module({
  controllers: [DashboardController],
  providers: [DashboardOperationsService],
  exports: [DashboardOperationsService],
})
export class DashboardModule {}

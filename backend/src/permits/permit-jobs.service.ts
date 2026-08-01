import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PermitValidationService } from './permit-validation.service';

@Injectable()
export class PermitJobsService {
  private readonly logger = new Logger(PermitJobsService.name);

  constructor(private readonly validation: PermitValidationService) {}

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async expirePermitsCron() {
    try {
      const result = await this.validation.expireDuePermits();
      if (result.expired > 0) {
        this.logger.log(`Expired ${result.expired} permit(s)`);
      }
    } catch (err) {
      this.logger.error('Permit expiry cron failed', err as Error);
    }
  }
}

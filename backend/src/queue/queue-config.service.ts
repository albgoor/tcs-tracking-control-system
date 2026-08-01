import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class QueueConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getOfferTtlMinutes(): Promise<number> {
    return this.readIntConfig(
      'QUEUE_OFFER_TTL_MINUTES',
      this.config.get<number>('app.queueOfferTtlMinutes') ?? 30,
    );
  }

  async getFillDeadlineHours(): Promise<number> {
    return this.readIntConfig(
      'INDIVIDUAL_FILL_DEADLINE_HOURS',
      this.config.get<number>('app.individualFillDeadlineHours') ?? 24,
    );
  }

  async getBoardPollSeconds(): Promise<number> {
    return this.readIntConfig('QUEUE_BOARD_POLL_SECONDS', 15);
  }

  async getLongWaitMinutes(): Promise<number> {
    return this.readIntConfig('QUEUE_LONG_WAIT_MINUTES', 60);
  }

  async getStuckMinutes(): Promise<number> {
    return this.readIntConfig('QUEUE_STUCK_MINUTES', 120);
  }

  private async readIntConfig(key: string, fallback: number): Promise<number> {
    const row = await this.prisma.systemConfig.findUnique({ where: { key } });
    if (!row?.value) return fallback;
    const parsed = parseInt(row.value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}

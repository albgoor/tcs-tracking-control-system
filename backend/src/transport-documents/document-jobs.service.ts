import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PermitStatus, TransportDocumentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentLifecycleService } from './document-lifecycle.service';

@Injectable()
export class DocumentJobsService {
  private readonly logger = new Logger(DocumentJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: DocumentLifecycleService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async expireDocumentsCron() {
    try {
      const due = await this.prisma.transportDocument.findMany({
        where: {
          status: {
            in: [
              TransportDocumentStatus.PREPARED,
              TransportDocumentStatus.GENERATED,
              TransportDocumentStatus.PRINTED,
              TransportDocumentStatus.ISSUED,
            ],
          },
          permit: {
            OR: [
              { status: PermitStatus.EXPIRED },
              { expiryDate: { lt: new Date() } },
            ],
          },
        },
        select: { id: true },
      });
      for (const d of due) {
        await this.lifecycle.transition(d.id, TransportDocumentStatus.EXPIRED);
      }
      if (due.length) {
        this.logger.log(`Expired ${due.length} transport document(s)`);
      }
    } catch (err) {
      this.logger.error('Document expiry cron failed', err as Error);
    }
  }
}

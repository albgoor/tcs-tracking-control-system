import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  AllocationLineStatus,
  AllocationSource,
  AuditAction,
  CaseAllocationStatus,
  CaseTimelineEventType,
  QueueEntryStatus,
  QueueOfferStatus,
  SlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QueueConfigService } from './queue-config.service';
import { QueueOfferService } from './queue-offer.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';

@Injectable()
export class QueueJobsService {
  private readonly logger = new Logger(QueueJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly queueConfig: QueueConfigService,
    private readonly offers: QueueOfferService,
    private readonly timeline: TransportCaseTimelineService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async expireOffersCron() {
    try {
      const result = await this.offers.expireDueOffers();
      if (result.expired > 0) {
        this.logger.log(
          `Expired ${result.expired} queue offer(s); refilled ${result.refilled} request(s)`,
        );
      }
    } catch (err) {
      this.logger.error('Offer expiry cron failed', err as Error);
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async reallocateIndividualSlotsCron() {
    try {
      const result = await this.reallocateOverdueIndividualSlots();
      if (result.converted > 0) {
        this.logger.log(
          `Converted ${result.converted} INDIVIDUAL slot(s) to COMPANY across ${result.requests} request(s)`,
        );
      }
    } catch (err) {
      this.logger.error('Reallocation cron failed', err as Error);
    }
  }

  async reallocateOverdueIndividualSlots() {
    const hours = await this.queueConfig.getFillDeadlineHours();
    const deadline = new Date(Date.now() - hours * 60 * 60_000);

    const requests = await this.prisma.transportRequest.findMany({
      where: {
        deletedAt: null,
        readyForQueue: true,
        individualOffersOpenedAt: { lte: deadline },
        slots: {
          some: {
            allocationSource: AllocationSource.INDIVIDUAL,
            status: SlotStatus.PENDING_ASSIGNMENT,
          },
        },
      },
      include: {
        company: { select: { id: true } },
        createdBy: { select: { id: true } },
      },
    });

    let converted = 0;
    for (const request of requests) {
      const n = await this.convertPendingIndividualSlots(request.id);
      converted += n;
      if (n > 0 && request.createdById) {
        await this.notifications.notify(
          request.createdById,
          'Individual slots reallocated',
          `${n} unfilled individual slot(s) on case ${request.caseNumber || request.requestNumber} were converted to company allocation after ${hours}h.`,
          `/allocation/${request.id}`,
          {
            type: 'INDIVIDUAL_REALLOCATION',
            transportRequestId: request.id,
            converted: n,
          },
        );
      }
    }

    return { converted, requests: requests.length };
  }

  private async convertPendingIndividualSlots(transportRequestId: string) {
    const slots = await this.prisma.requestVehicleSlot.findMany({
      where: {
        transportRequestId,
        allocationSource: AllocationSource.INDIVIDUAL,
        status: SlotStatus.PENDING_ASSIGNMENT,
      },
      orderBy: { slotIndex: 'asc' },
    });
    if (!slots.length) return 0;

    const maxLine = await this.prisma.vehicleAllocation.aggregate({
      where: { transportRequestId },
      _max: { lineIndex: true },
    });
    let nextLine = (maxLine._max.lineIndex ?? 0) + 1;

    await this.prisma.$transaction(async (tx) => {
      for (const slot of slots) {
        await tx.queueOffer.updateMany({
          where: {
            slotId: slot.id,
            status: QueueOfferStatus.PENDING,
          },
          data: {
            status: QueueOfferStatus.EXPIRED,
            respondedAt: new Date(),
          },
        });

        if (slot.vehicleId || slot.driverUserId) {
          await tx.queueEntry.updateMany({
            where: {
              slotId: slot.id,
              status: {
                in: [QueueEntryStatus.CALLED, QueueEntryStatus.WAITING],
              },
            },
            data: {
              status: QueueEntryStatus.EXPIRED,
              expiredAt: new Date(),
              slotId: null,
            },
          });
        }

        await tx.requestVehicleSlot.update({
          where: { id: slot.id },
          data: {
            allocationSource: AllocationSource.COMPANY,
            vehicleId: null,
            driverUserId: null,
            preliminaryAt: null,
            cancelledAt: null,
            status: SlotStatus.PENDING_ASSIGNMENT,
          },
        });

        const existingAlloc = await tx.vehicleAllocation.findUnique({
          where: { slotId: slot.id },
        });
        if (!existingAlloc) {
          await tx.vehicleAllocation.create({
            data: {
              transportRequestId,
              slotId: slot.id,
              lineIndex: nextLine++,
              status: AllocationLineStatus.WAITING,
            },
          });
        }
      }

      await tx.transportRequest.update({
        where: { id: transportRequestId },
        data: {
          allocationStatus: CaseAllocationStatus.PARTIALLY_ALLOCATED,
        },
      });
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.ALLOCATION_UPDATED,
      title: 'Individual quota reallocated',
      body: `${slots.length} unfilled individual slot(s) converted to company allocation after deadline`,
      metadata: { convertedSlotIds: slots.map((s) => s.id) },
    });

    await this.audit.log({
      action: AuditAction.OVERRIDE,
      entityType: 'TransportRequest',
      entityId: transportRequestId,
      metadata: {
        individualToCompany: true,
        slotIds: slots.map((s) => s.id),
      },
    });

    return slots.length;
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  CaseTimelineEventType,
  QueueEntryStatus,
  QueueOfferStatus,
  Role,
  SlotStatus,
  VehicleHistoryEventType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { QueueOfferService } from './queue-offer.service';
import { QueueService } from './queue.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import { QueueTimelineService } from './queue-timeline.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  AdjustPositionDto,
  CallNextDto,
  ForceMoveDto,
  SuspendNotesDto,
} from './dto/queue-ops.dto';
import {
  canCallNext,
  canForceMove,
  canReopenEntry,
  canSuspendQueue,
} from './queue-ops.helpers';

@Injectable()
export class QueueOpsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly offers: QueueOfferService,
    private readonly queue: QueueService,
    private readonly vehicleHistory: VehicleHistoryService,
  ) {}

  async callNext(dto: CallNextDto, actor: AuthUser) {
    if (!canCallNext(actor.role)) {
      throw new ForbiddenException('Insufficient role to call next');
    }
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: dto.transportRequestId, deletedAt: null },
    });
    if (!request) throw new NotFoundException('Transport request not found');
    if (request.queueSuspendedAt) {
      throw new BadRequestException('Queue is suspended for this request');
    }

    const pendingWhere = {
      transportRequestId: dto.transportRequestId,
      status: QueueOfferStatus.PENDING,
      ...(dto.slotId ? { slotId: dto.slotId } : {}),
    };
    const pending = await this.prisma.queueOffer.findMany({
      where: pendingWhere,
    });

    for (const offer of pending) {
      await this.offers.skipOffer(offer.id, actor);
    }

    const calledAt = new Date();
    const result = await this.offers.openOffersForRequest(
      dto.transportRequestId,
      actor.id,
    );
    const notifiedOffers = await this.prisma.queueOffer.findMany({
      where: {
        transportRequestId: dto.transportRequestId,
        status: QueueOfferStatus.PENDING,
        notifiedAt: { gte: calledAt },
        ...(dto.slotId ? { slotId: dto.slotId } : {}),
      },
      select: { id: true, vehicleId: true },
    });

    await this.timeline.record({
      transportRequestId: dto.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_CALLED,
      title: 'Call next',
      body: dto.slotId
        ? `Ops called next for slot ${dto.slotId}`
        : 'Ops called next for request',
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({
        slotId: dto.slotId,
        skippedOffers: pending.length,
        opened: (result as { opened?: number }).opened ?? 0,
      }),
    });

    await this.audit.log({
      action: AuditAction.ASSIGN,
      entityType: 'TransportRequest',
      entityId: dto.transportRequestId,
      userId: actor.id,
      metadata: {
        op: 'CALL_NEXT',
        slotId: dto.slotId,
        skipped: pending.length,
      },
    });
    await this.vehicleHistory.recordForVehicles(
      notifiedOffers.map((offer) => offer.vehicleId),
      {
        eventType: VehicleHistoryEventType.CALLED,
        eventTitle: 'Called to queue',
        transportRequestId: dto.transportRequestId,
        actorUserId: actor.id,
      },
    );

    return { skipped: pending.length, ...result };
  }

  async forceMove(dto: ForceMoveDto, actor: AuthUser) {
    if (!canForceMove(actor.role)) {
      throw new ForbiddenException('Only supervisors can force-move');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: dto.vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (!vehicle.queuePositionAt) {
      throw new BadRequestException('Vehicle is not in the standing queue');
    }

    let positionAt: Date;
    if (dto.behindVehicleId) {
      const behind = await this.prisma.vehicle.findFirst({
        where: { id: dto.behindVehicleId, deletedAt: null },
      });
      if (!behind?.queuePositionAt) {
        throw new BadRequestException('Behind vehicle is not in queue');
      }
      if (behind.vehicleType !== vehicle.vehicleType) {
        throw new BadRequestException('Vehicles must share the same type');
      }
      positionAt = new Date(behind.queuePositionAt.getTime() + 1);
    } else if (dto.newPositionAt) {
      positionAt = new Date(dto.newPositionAt);
    } else {
      throw new BadRequestException(
        'Provide newPositionAt or behindVehicleId',
      );
    }

    const updated = await this.prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { queuePositionAt: positionAt },
    });

    await this.audit.log({
      action: AuditAction.OVERRIDE,
      entityType: 'Vehicle',
      entityId: vehicle.id,
      userId: actor.id,
      metadata: {
        op: 'FORCE_MOVE',
        previous: vehicle.queuePositionAt,
        next: positionAt,
        behindVehicleId: dto.behindVehicleId,
      },
    });

    // Best-effort timeline on any open offer for this vehicle
    const openOffer = await this.prisma.queueOffer.findFirst({
      where: { vehicleId: vehicle.id, status: QueueOfferStatus.PENDING },
    });
    if (openOffer) {
      await this.timeline.record({
        transportRequestId: openOffer.transportRequestId,
        eventType: CaseTimelineEventType.QUEUE_POSITION_ADJUSTED,
        title: 'Force move',
        body: `Vehicle ${vehicle.plateNumber} repositioned in standing queue`,
        actorUserId: actor.id,
        metadata: QueueTimelineService.meta({
          vehicleId: vehicle.id,
          offerId: openOffer.id,
          slotId: openOffer.slotId,
        }),
      });
    }

    return updated;
  }

  async adjustPosition(dto: AdjustPositionDto, actor: AuthUser) {
    if (!canForceMove(actor.role)) {
      throw new ForbiddenException('Only supervisors can adjust position');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: dto.vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (!vehicle.queuePositionAt) {
      throw new BadRequestException('Vehicle is not in the standing queue');
    }

    const positionAt = new Date(dto.positionAt);
    const updated = await this.prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { queuePositionAt: positionAt },
    });

    await this.audit.log({
      action: AuditAction.OVERRIDE,
      entityType: 'Vehicle',
      entityId: vehicle.id,
      userId: actor.id,
      metadata: {
        op: 'ADJUST_POSITION',
        previous: vehicle.queuePositionAt,
        next: positionAt,
      },
    });

    return updated;
  }

  async suspendRequest(
    transportRequestId: string,
    dto: SuspendNotesDto,
    actor: AuthUser,
  ) {
    if (!canSuspendQueue(actor.role)) {
      throw new ForbiddenException('Only supervisors can suspend the queue');
    }
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
    });
    if (!request) throw new NotFoundException('Transport request not found');
    if (request.queueSuspendedAt) {
      throw new BadRequestException('Queue already suspended');
    }

    const updated = await this.prisma.transportRequest.update({
      where: { id: transportRequestId },
      data: {
        queueSuspendedAt: new Date(),
        queueSuspendedById: actor.id,
      },
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_SUSPENDED,
      title: 'Queue suspended',
      body: dto.notes ?? 'Operations suspended individual offers',
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({ notes: dto.notes }),
    });

    await this.audit.log({
      action: AuditAction.SUSPEND,
      entityType: 'TransportRequest',
      entityId: transportRequestId,
      userId: actor.id,
      metadata: { notes: dto.notes },
    });

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Queue suspended',
        `Queue for ${request.requestNumber} was suspended`,
        `/queue/${transportRequestId}`,
        { type: 'QUEUE_SUSPENDED', transportRequestId },
      );
    }

    return updated;
  }

  async resumeRequest(
    transportRequestId: string,
    dto: SuspendNotesDto,
    actor: AuthUser,
  ) {
    if (!canSuspendQueue(actor.role)) {
      throw new ForbiddenException('Only supervisors can resume the queue');
    }
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
    });
    if (!request) throw new NotFoundException('Transport request not found');
    if (!request.queueSuspendedAt) {
      throw new BadRequestException('Queue is not suspended');
    }

    const updated = await this.prisma.transportRequest.update({
      where: { id: transportRequestId },
      data: {
        queueSuspendedAt: null,
        queueSuspendedById: null,
      },
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_RESUMED,
      title: 'Queue resumed',
      body: dto.notes ?? 'Operations resumed individual offers',
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({ notes: dto.notes }),
    });

    await this.audit.log({
      action: AuditAction.RESUME,
      entityType: 'TransportRequest',
      entityId: transportRequestId,
      userId: actor.id,
      metadata: { notes: dto.notes },
    });

    await this.offers.openOffersForRequest(transportRequestId, actor.id);

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Queue resumed',
        `Queue for ${request.requestNumber} was resumed`,
        `/queue/${transportRequestId}`,
        { type: 'QUEUE_RESUMED', transportRequestId },
      );
    }

    return updated;
  }

  async reopenEntry(queueEntryId: string, actor: AuthUser) {
    if (!canReopenEntry(actor.role)) {
      throw new ForbiddenException('Only supervisors can reopen entries');
    }
    const entry = await this.prisma.queueEntry.findUnique({
      where: { id: queueEntryId },
      include: { slot: true, transportRequest: true },
    });
    if (!entry) throw new NotFoundException('Queue entry not found');
    if (
      entry.status !== QueueEntryStatus.EXPIRED &&
      entry.status !== QueueEntryStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Only EXPIRED or CANCELLED entries can be reopened',
      );
    }
    if (entry.transportRequest.queueSuspendedAt) {
      throw new BadRequestException('Queue is suspended for this request');
    }

    const updated = await this.prisma.queueEntry.update({
      where: { id: queueEntryId },
      data: {
        status: QueueEntryStatus.WAITING,
        expiredAt: null,
        cancelledAt: null,
        completedAt: null,
        calledAt: null,
      },
    });

    if (entry.slotId) {
      await this.prisma.requestVehicleSlot.update({
        where: { id: entry.slotId },
        data: {
          status: SlotStatus.PENDING_ASSIGNMENT,
          vehicleId: null,
          driverUserId: null,
          preliminaryAt: null,
          finalConfirmedAt: null,
          cancelledAt: null,
        },
      });
      await this.prisma.queueEntry.update({
        where: { id: queueEntryId },
        data: { slotId: null, vehicleId: null },
      });
    }

    await this.timeline.record({
      transportRequestId: entry.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_REOPENED,
      title: 'Queue entry reopened',
      body: `Entry #${entry.queueNumber} reopened`,
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({
        queueEntryId: entry.id,
        slotId: entry.slotId,
      }),
    });

    await this.audit.log({
      action: AuditAction.REOPEN,
      entityType: 'QueueEntry',
      entityId: entry.id,
      userId: actor.id,
      metadata: { previousStatus: entry.status },
    });

    if (entry.driverUserId) {
      await this.notifications.notify(
        entry.driverUserId,
        'Queue entry reopened',
        `Your queue entry #${entry.queueNumber} was reopened`,
        `/queue/${entry.transportRequestId}`,
        {
          type: 'QUEUE_REOPENED',
          queueEntryId: entry.id,
          transportRequestId: entry.transportRequestId,
        },
      );
    }

    await this.offers.openOffersForRequest(
      entry.transportRequestId,
      actor.id,
    );

    return updated;
  }

  async cancelEntry(queueEntryId: string, actor: AuthUser) {
    if (
      actor.role !== Role.ADMIN &&
      actor.role !== Role.CONTROLLER &&
      actor.role !== Role.SUPERVISOR &&
      actor.role !== Role.INDIVIDUAL_CARRIER
    ) {
      throw new ForbiddenException('Cannot cancel queue entry');
    }
    return this.queue.cancelPreliminary(queueEntryId, actor);
  }
}

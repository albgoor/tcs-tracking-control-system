import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QueueConfigService } from './queue-config.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { QueueTimelineService } from './queue-timeline.service';
import { ResourceAccessService } from '../access/resource-access.service';
import {
  AllocationSource,
  AuditAction,
  CaseTimelineEventType,
  QueueEntryStatus,
  QueueOfferStatus,
  Role,
  SlotStatus,
  VehicleHistoryEventType,
  VehicleStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';

const ACTIVE_SLOT: SlotStatus[] = [
  SlotStatus.PENDING_ASSIGNMENT,
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.READY_FOR_LOADING,
  SlotStatus.DOCUMENT_ISSUED,
];

@Injectable()
export class QueueOfferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly queueConfig: QueueConfigService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly vehicleHistory: VehicleHistoryService,
    private readonly access: ResourceAccessService,
  ) {}

  /**
   * Open offers for open INDIVIDUAL slots on a ready-for-queue request.
   * Only top N standing-queue vehicles of matching type are notified.
   */
  async openOffersForRequest(transportRequestId: string, actorId?: string) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
    });
    if (!request) throw new NotFoundException('Transport request not found');
    if (!request.readyForQueue) {
      return { opened: 0, reason: 'not_ready' };
    }
    if (request.queueSuspendedAt) {
      return { opened: 0, reason: 'suspended' };
    }

    const openSlots = await this.prisma.requestVehicleSlot.findMany({
      where: {
        transportRequestId,
        allocationSource: AllocationSource.INDIVIDUAL,
        status: SlotStatus.PENDING_ASSIGNMENT,
        vehicleId: null,
      },
      orderBy: { slotIndex: 'asc' },
    });
    if (!openSlots.length) {
      return { opened: 0, reason: 'no_open_slots' };
    }

    // Slots that already have a PENDING offer should not get another
    const pendingOffers = await this.prisma.queueOffer.findMany({
      where: {
        transportRequestId,
        status: QueueOfferStatus.PENDING,
      },
      select: { slotId: true, vehicleId: true },
    });
    const pendingSlotIds = new Set(pendingOffers.map((o) => o.slotId));
    const pendingVehicleIds = new Set(pendingOffers.map((o) => o.vehicleId));
    const slotsNeedingOffers = openSlots.filter((s) => !pendingSlotIds.has(s.id));
    if (!slotsNeedingOffers.length) {
      return { opened: 0, reason: 'slots_already_offered' };
    }

    const busyVehicleIds = await this.findBusyVehicleIds();
    const candidates = await this.prisma.vehicle.findMany({
      where: {
        deletedAt: null,
        status: VehicleStatus.ACTIVE,
        vehicleType: request.vehicleType,
        queuePositionAt: { not: null },
        ownerUserId: { not: null },
        id: { notIn: [...busyVehicleIds, ...pendingVehicleIds] },
      },
      orderBy: [{ queuePositionAt: 'asc' }, { id: 'asc' }],
      take: slotsNeedingOffers.length,
      include: {
        ownerUser: { select: { id: true, role: true, fullName: true } },
      },
    });

    const eligible = candidates.filter(
      (v) =>
        v.ownerUserId &&
        v.ownerUser?.role === Role.INDIVIDUAL_CARRIER,
    );
    if (!eligible.length) {
      return { opened: 0, reason: 'no_candidates' };
    }

    const ttlMinutes = await this.queueConfig.getOfferTtlMinutes();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);
    let opened = 0;

    for (let i = 0; i < Math.min(eligible.length, slotsNeedingOffers.length); i++) {
      const vehicle = eligible[i];
      const slot = slotsNeedingOffers[i];
      const driverUserId = vehicle.ownerUserId!;

      const notification = await this.notifications.notify(
        driverUserId,
        'Queue offer',
        `You have been offered a transport slot for case ${request.caseNumber || request.requestNumber}. Respond within ${ttlMinutes} minutes.`,
        `/queue/${transportRequestId}`,
        {
          type: 'QUEUE_OFFER',
          transportRequestId,
          slotId: slot.id,
          vehicleId: vehicle.id,
        },
      );

      const offer = await this.prisma.queueOffer.create({
        data: {
          transportRequestId,
          slotId: slot.id,
          vehicleId: vehicle.id,
          driverUserId,
          status: QueueOfferStatus.PENDING,
          notifiedAt: now,
          expiresAt,
          notificationId: notification.id,
        },
      });

      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          metadata: {
            type: 'QUEUE_OFFER',
            transportRequestId,
            slotId: slot.id,
            vehicleId: vehicle.id,
            offerId: offer.id,
          },
        },
      });

      await this.audit.log({
        action: AuditAction.ASSIGN,
        entityType: 'QueueOffer',
        entityId: offer.id,
        userId: actorId,
        metadata: {
          transportRequestId,
          slotId: slot.id,
          vehicleId: vehicle.id,
          expiresAt,
        },
      });

      await this.timeline.record({
        transportRequestId,
        eventType: CaseTimelineEventType.QUEUE_NOTIFICATION_SENT,
        title: 'Queue offer sent',
        body: `Offer sent to ${vehicle.plateNumber}`,
        actorUserId: actorId,
        metadata: QueueTimelineService.meta({
          offerId: offer.id,
          slotId: slot.id,
          vehicleId: vehicle.id,
        }),
      });
      await this.vehicleHistory.recordEvent({
        vehicleId: offer.vehicleId,
        eventType: VehicleHistoryEventType.NOTIFIED,
        eventTitle: 'Queue offer notification sent',
        transportRequestId,
        queueEntryId: null,
        referenceType: 'QueueOffer',
        referenceId: offer.id,
        actorUserId: actorId,
      });

      opened += 1;
    }

    if (opened > 0 && !request.individualOffersOpenedAt) {
      await this.prisma.transportRequest.update({
        where: { id: transportRequestId },
        data: { individualOffersOpenedAt: now },
      });
    }

    return { opened, expiresAt };
  }

  async listMyOffers(actor: AuthUser) {
    if (
      actor.role !== Role.INDIVIDUAL_CARRIER &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    return this.prisma.queueOffer.findMany({
      where: {
        ...(actor.role === Role.INDIVIDUAL_CARRIER
          ? { driverUserId: actor.id }
          : {}),
        status: QueueOfferStatus.PENDING,
      },
      include: {
        transportRequest: {
          select: {
            id: true,
            caseNumber: true,
            requestNumber: true,
            cargoName: true,
            vehicleType: true,
            loadingLocation: true,
            unloadingLocation: true,
            status: true,
            readyForQueue: true,
          },
        },
        slot: { select: { id: true, slotIndex: true, status: true } },
        vehicle: { select: { id: true, plateNumber: true, vehicleType: true } },
      },
      orderBy: { expiresAt: 'asc' },
    });
  }

  async acceptOffer(offerId: string, actor: AuthUser) {
    const offer = await this.prisma.queueOffer.findUnique({
      where: { id: offerId },
      include: {
        slot: true,
        vehicle: true,
        transportRequest: true,
      },
    });
    if (!offer) throw new NotFoundException('Offer not found');
    if (
      offer.driverUserId !== actor.id &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    if (offer.status !== QueueOfferStatus.PENDING) {
      throw new BadRequestException('Offer is not pending');
    }
    if (offer.expiresAt.getTime() < Date.now()) {
      await this.expireOffer(offer.id);
      throw new BadRequestException('Offer has expired');
    }
    if (
      offer.slot.status !== SlotStatus.PENDING_ASSIGNMENT ||
      offer.slot.vehicleId
    ) {
      throw new BadRequestException('Slot is no longer available');
    }

    await this.assertVehicleFree(offer.vehicleId);
    await this.assertDriverFree(offer.driverUserId);

    const maxQueue = await this.prisma.queueEntry.aggregate({
      where: { transportRequestId: offer.transportRequestId },
      _max: { queueNumber: true },
    });
    const queueNumber = (maxQueue._max.queueNumber ?? 0) + 1;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedOffer = await tx.queueOffer.update({
        where: { id: offer.id },
        data: {
          status: QueueOfferStatus.ACCEPTED,
          respondedAt: now,
        },
      });

      await tx.requestVehicleSlot.update({
        where: { id: offer.slotId },
        data: {
          vehicleId: offer.vehicleId,
          driverUserId: offer.driverUserId,
        },
      });

      const entry = await tx.queueEntry.create({
        data: {
          transportRequestId: offer.transportRequestId,
          driverUserId: offer.driverUserId,
          vehicleId: offer.vehicleId,
          queueNumber,
          status: QueueEntryStatus.CALLED,
          calledAt: now,
          slotId: offer.slotId,
        },
      });

      return { offer: updatedOffer, entry };
    });

    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'QueueOffer',
      entityId: offer.id,
      userId: actor.id,
      metadata: { accepted: true, queueEntryId: result.entry.id },
    });

    await this.timeline.record({
      transportRequestId: offer.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_CALLED,
      title: 'Offer accepted',
      body: `Carrier accepted offer; queue #${result.entry.queueNumber}`,
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({
        offerId: offer.id,
        slotId: offer.slotId,
        queueEntryId: result.entry.id,
        vehicleId: offer.vehicleId,
      }),
    });
    await this.vehicleHistory.recordEvent({
      vehicleId: offer.vehicleId,
      eventType: VehicleHistoryEventType.PRELIMINARY_ACCEPTED,
      eventTitle: 'Queue offer accepted',
      transportRequestId: offer.transportRequestId,
      queueEntryId: result.entry.id,
      referenceType: 'QueueOffer',
      referenceId: offer.id,
      actorUserId: actor.id,
    });

    return result;
  }

  async declineOffer(offerId: string, actor: AuthUser) {
    const offer = await this.loadPendingOfferForCarrier(offerId, actor);
    await this.closeOffer(offer.id, QueueOfferStatus.DECLINED, actor.id);
    await this.openOffersForRequest(offer.transportRequestId, actor.id);
    return { declined: true };
  }

  async skipOffer(offerId: string, actor: AuthUser) {
    const ops: Role[] = [Role.ADMIN, Role.SUPERVISOR, Role.LOGISTICS_OPERATOR];
    if (!ops.includes(actor.role as Role)) {
      throw new ForbiddenException('Only operations can skip offers');
    }
    this.access.assertCanManageQueueOps(actor);
    const offer = await this.prisma.queueOffer.findUnique({
      where: { id: offerId },
    });
    if (!offer) throw new NotFoundException('Offer not found');
    if (offer.status !== QueueOfferStatus.PENDING) {
      throw new BadRequestException('Offer is not pending');
    }
    await this.closeOffer(offer.id, QueueOfferStatus.SKIPPED, actor.id);
    await this.timeline.record({
      transportRequestId: offer.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_SKIPPED,
      title: 'Offer skipped',
      body: 'Operations skipped pending offer',
      actorUserId: actor.id,
      metadata: QueueTimelineService.meta({
        offerId: offer.id,
        slotId: offer.slotId,
        vehicleId: offer.vehicleId,
      }),
    });
    await this.audit.log({
      action: AuditAction.SKIP,
      entityType: 'QueueOffer',
      entityId: offer.id,
      userId: actor.id,
    });
    await this.openOffersForRequest(offer.transportRequestId, actor.id);
    return { skipped: true };
  }

  async expireDueOffers() {
    const due = await this.prisma.queueOffer.findMany({
      where: {
        status: QueueOfferStatus.PENDING,
        expiresAt: { lte: new Date() },
      },
      select: { id: true, transportRequestId: true },
    });
    const requestIds = new Set<string>();
    for (const offer of due) {
      await this.expireOffer(offer.id);
      requestIds.add(offer.transportRequestId);
    }
    for (const requestId of requestIds) {
      await this.openOffersForRequest(requestId);
    }
    return { expired: due.length, refilled: requestIds.size };
  }

  private async expireOffer(offerId: string) {
    const offer = await this.prisma.queueOffer.findUnique({
      where: { id: offerId },
    });
    await this.closeOffer(offerId, QueueOfferStatus.EXPIRED);
    if (offer) {
      await this.timeline.record({
        transportRequestId: offer.transportRequestId,
        eventType: CaseTimelineEventType.QUEUE_EXPIRED,
        title: 'Offer expired',
        body: 'No response within offer TTL',
        metadata: QueueTimelineService.meta({
          offerId: offer.id,
          slotId: offer.slotId,
          vehicleId: offer.vehicleId,
        }),
      });
      if (offer.driverUserId) {
        await this.notifications.notify(
          offer.driverUserId,
          'Queue offer expired',
          'Your queue offer expired with no response',
          `/queue/${offer.transportRequestId}`,
          {
            type: 'QUEUE_EXPIRED',
            offerId: offer.id,
            transportRequestId: offer.transportRequestId,
          },
        );
      }
    }
  }

  private async closeOffer(
    offerId: string,
    status: QueueOfferStatus,
    actorId?: string,
  ) {
    const offer = await this.prisma.queueOffer.update({
      where: { id: offerId },
      data: {
        status,
        respondedAt: new Date(),
      },
    });
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'QueueOffer',
      entityId: offerId,
      userId: actorId,
      metadata: { status },
    });
    const eventType =
      status === QueueOfferStatus.EXPIRED
        ? VehicleHistoryEventType.EXPIRED
        : status === QueueOfferStatus.SKIPPED ||
            status === QueueOfferStatus.DECLINED
          ? VehicleHistoryEventType.NO_RESPONSE
          : null;
    if (eventType) {
      await this.vehicleHistory.recordEvent({
        vehicleId: offer.vehicleId,
        eventType,
        eventTitle:
          status === QueueOfferStatus.EXPIRED
            ? 'Queue offer expired'
            : `Queue offer ${status.toLowerCase()}`,
        transportRequestId: offer.transportRequestId,
        referenceType: 'QueueOffer',
        referenceId: offer.id,
        actorUserId: actorId,
      });
    }
    return offer;
  }

  private async loadPendingOfferForCarrier(offerId: string, actor: AuthUser) {
    const offer = await this.prisma.queueOffer.findUnique({
      where: { id: offerId },
    });
    if (!offer) throw new NotFoundException('Offer not found');
    if (
      offer.driverUserId !== actor.id &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    if (offer.status !== QueueOfferStatus.PENDING) {
      throw new BadRequestException('Offer is not pending');
    }
    return offer;
  }

  private async findBusyVehicleIds(): Promise<string[]> {
    const [activeSlots, pendingOffers] = await Promise.all([
      this.prisma.requestVehicleSlot.findMany({
        where: {
          vehicleId: { not: null },
          status: { in: ACTIVE_SLOT },
        },
        select: { vehicleId: true },
      }),
      this.prisma.queueOffer.findMany({
        where: { status: QueueOfferStatus.PENDING },
        select: { vehicleId: true },
      }),
    ]);
    return [
      ...new Set([
        ...activeSlots.map((s) => s.vehicleId!).filter(Boolean),
        ...pendingOffers.map((o) => o.vehicleId),
      ]),
    ];
  }

  private async assertVehicleFree(vehicleId: string) {
    const active = await this.prisma.requestVehicleSlot.findFirst({
      where: { vehicleId, status: { in: ACTIVE_SLOT } },
    });
    if (active) {
      throw new BadRequestException(
        'Vehicle is already assigned to an active transport slot',
      );
    }
  }

  private async assertDriverFree(driverUserId: string) {
    const active = await this.prisma.requestVehicleSlot.findFirst({
      where: { driverUserId, status: { in: ACTIVE_SLOT } },
    });
    if (active) {
      throw new BadRequestException(
        'Driver already has an active transport slot',
      );
    }
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import {
  AllocationSource,
  AuditAction,
  CaseTimelineEventType,
  PermitStatus,
  QueueEntryStatus,
  QueueOfferStatus,
  Role,
  SlotStatus,
  TransportDocumentStatus,
  TransportRequestStatus,
  VehicleHistoryEventType,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QueueOfferService } from './queue-offer.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { PermitValidationService } from '../permits/permit-validation.service';
import { DocumentLifecycleService } from '../transport-documents/document-lifecycle.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import {
  AssignCompanyVehicleDto,
  FinalConfirmDto,
  JoinQueueDto,
  OverrideAllocateDto,
  PreliminaryConfirmDto,
} from './dto/queue.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';

const ACTIVE_SLOT: SlotStatus[] = [
  SlotStatus.PENDING_ASSIGNMENT,
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.READY_FOR_LOADING,
  SlotStatus.DOCUMENT_ISSUED,
];

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly offers: QueueOfferService,
    private readonly timeline: TransportCaseTimelineService,
    @Inject(forwardRef(() => PermitValidationService))
    private readonly permitValidation: PermitValidationService,
    @Inject(forwardRef(() => DocumentLifecycleService))
    private readonly documents: DocumentLifecycleService,
    private readonly vehicleHistory: VehicleHistoryService,
    private readonly access: ResourceAccessService,
  ) {}

  async enrollVehicle(vehicleId: string, actor: AuthUser) {
    if (
      actor.role !== Role.INDIVIDUAL_CARRIER &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Only individual carriers can enroll');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      if (vehicle.ownerUserId !== actor.id) {
        throw new ForbiddenException('Access denied');
      }
      if (actor.companyId) {
        throw new ForbiddenException(
          'Individual carriers must not be linked to a company',
        );
      }
    }
    if (vehicle.status !== VehicleStatus.ACTIVE) {
      throw new BadRequestException('Vehicle must be ACTIVE');
    }
    if (vehicle.queuePositionAt) {
      return this.getVehiclePosition(vehicleId, actor);
    }
    await this.prisma.vehicle.update({
      where: { id: vehicleId },
      data: { queuePositionAt: new Date() },
    });
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Vehicle',
      entityId: vehicleId,
      userId: actor.id,
      metadata: { enrolledInQueue: true },
    });
    await this.vehicleHistory.recordEvent({
      vehicleId,
      eventType: VehicleHistoryEventType.JOINED,
      eventTitle: 'Joined vehicle queue',
      actorUserId: actor.id,
    });
    return this.getVehiclePosition(vehicleId, actor);
  }

  async leaveQueue(vehicleId: string, actor: AuthUser) {
    if (
      actor.role !== Role.INDIVIDUAL_CARRIER &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('Only individual carriers can leave queue');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (
      actor.role === Role.INDIVIDUAL_CARRIER &&
      vehicle.ownerUserId !== actor.id
    ) {
      throw new ForbiddenException('Access denied');
    }

    const activeOffer = await this.prisma.queueOffer.findFirst({
      where: {
        vehicleId,
        status: QueueOfferStatus.PENDING,
      },
    });
    if (activeOffer) {
      throw new BadRequestException(
        'Cannot leave queue while a pending offer exists',
      );
    }
    const activeSlot = await this.prisma.requestVehicleSlot.findFirst({
      where: { vehicleId, status: { in: ACTIVE_SLOT } },
    });
    if (activeSlot) {
      throw new BadRequestException(
        'Cannot leave queue while assigned to an active slot',
      );
    }

    await this.prisma.vehicle.update({
      where: { id: vehicleId },
      data: { queuePositionAt: null },
    });
    return { left: true };
  }

  async getVehiclePosition(vehicleId: string, actor: AuthUser) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (
      actor.role === Role.INDIVIDUAL_CARRIER &&
      vehicle.ownerUserId !== actor.id
    ) {
      throw new ForbiddenException('Access denied');
    }
    if (!vehicle.queuePositionAt) {
      return {
        vehicleId,
        vehicleType: vehicle.vehicleType,
        queued: false,
        position: null,
        depth: await this.countQueuedByType(vehicle.vehicleType),
        queuePositionAt: null,
        queueCancelCount: vehicle.queueCancelCount,
        lastQueueCancelAt: vehicle.lastQueueCancelAt,
      };
    }

    const ahead = await this.prisma.vehicle.count({
      where: {
        deletedAt: null,
        status: VehicleStatus.ACTIVE,
        vehicleType: vehicle.vehicleType,
        queuePositionAt: { not: null },
        OR: [
          { queuePositionAt: { lt: vehicle.queuePositionAt } },
          {
            queuePositionAt: vehicle.queuePositionAt,
            id: { lt: vehicle.id },
          },
        ],
      },
    });
    const depth = await this.countQueuedByType(vehicle.vehicleType);
    return {
      vehicleId,
      vehicleType: vehicle.vehicleType,
      queued: true,
      position: ahead + 1,
      depth,
      queuePositionAt: vehicle.queuePositionAt,
      queueCancelCount: vehicle.queueCancelCount,
      lastQueueCancelAt: vehicle.lastQueueCancelAt,
    };
  }

  async getQueueDepthByType() {
    const rows = await this.prisma.vehicle.groupBy({
      by: ['vehicleType'],
      where: {
        deletedAt: null,
        status: VehicleStatus.ACTIVE,
        queuePositionAt: { not: null },
        ownerUserId: { not: null },
      },
      _count: { _all: true },
    });
    const allTypes = Object.values(VehicleType);
    return allTypes.map((vehicleType) => ({
      vehicleType,
      depth: rows.find((r) => r.vehicleType === vehicleType)?._count._all ?? 0,
    }));
  }

  private async countQueuedByType(vehicleType: VehicleType) {
    return this.prisma.vehicle.count({
      where: {
        deletedAt: null,
        status: VehicleStatus.ACTIVE,
        vehicleType,
        queuePositionAt: { not: null },
      },
    });
  }

  async listAvailablePermits(actor: AuthUser) {
    if (
      actor.role !== Role.INDIVIDUAL_CARRIER &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException(
        'Only individual carriers can list available permits',
      );
    }

    const requests = await this.prisma.transportRequest.findMany({
      where: {
        deletedAt: null,
        readyForQueue: true,
        status: {
          in: [TransportRequestStatus.APPROVED, TransportRequestStatus.ASSIGNED],
        },
        slots: {
          some: {
            allocationSource: AllocationSource.INDIVIDUAL,
            status: SlotStatus.PENDING_ASSIGNMENT,
            vehicleId: null,
          },
        },
      },
      select: {
        id: true,
        caseNumber: true,
        requestNumber: true,
        cargoName: true,
        vehicleType: true,
        loadingLocation: true,
        unloadingLocation: true,
        numberOfTrucks: true,
        weightTons: true,
        status: true,
        readyForQueue: true,
        permit: {
          select: {
            permitNumber: true,
            status: true,
            issueDate: true,
            expiryDate: true,
          },
        },
        slots: {
          where: {
            allocationSource: AllocationSource.INDIVIDUAL,
            status: SlotStatus.PENDING_ASSIGNMENT,
            vehicleId: null,
          },
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map((request) => ({
      id: request.id,
      caseNumber: request.caseNumber,
      requestNumber: request.requestNumber,
      cargoName: request.cargoName,
      vehicleType: request.vehicleType,
      loadingLocation: request.loadingLocation,
      unloadingLocation: request.unloadingLocation,
      numberOfTrucks: request.numberOfTrucks,
      weightTons: request.weightTons,
      status: request.status,
      readyForQueue: request.readyForQueue,
      permit: request.permit,
      openIndividualSlots: request.slots.length,
    }));
  }

  async getBoard(transportRequestId: string, actor: AuthUser) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
      include: {
        slots: {
          orderBy: { slotIndex: 'asc' },
          include: {
            vehicle: true,
            driverUser: { select: { id: true, fullName: true, phone: true } },
            queueEntry: true,
            transportDocument: true,
            queueOffers: {
              where: { status: QueueOfferStatus.PENDING },
              orderBy: { expiresAt: 'asc' },
              take: 1,
              include: {
                vehicle: {
                  select: { id: true, plateNumber: true, vehicleType: true },
                },
                driverUser: {
                  select: { id: true, fullName: true },
                },
              },
            },
          },
        },
        queueEntries: {
          orderBy: { queueNumber: 'asc' },
          include: {
            driverUser: { select: { id: true, fullName: true, phone: true } },
          },
        },
        permit: true,
      },
    });
    if (!request) throw new NotFoundException('Transport request not found');

    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId || request.companyId !== actor.companyId) {
        throw new ForbiddenException('Access denied');
      }
    }

    if (actor.role === Role.DRIVER) {
      throw new ForbiddenException(
        'Company drivers cannot access the individual queue board',
      );
    }

    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      const individualSlots = request.slots.filter(
        (s) => s.allocationSource === AllocationSource.INDIVIDUAL,
      );
      const ownSlots = individualSlots.filter(
        (s) =>
          !s.driverUserId ||
          s.driverUserId === actor.id ||
          s.status === SlotStatus.PENDING_ASSIGNMENT,
      );
      const openCapacity = individualSlots.filter(
        (s) =>
          s.status === SlotStatus.PENDING_ASSIGNMENT &&
          !s.vehicleId,
      ).length;
      const ownEntries = request.queueEntries.filter(
        (e) => e.driverUserId === actor.id,
      );
      const ownDocuments = ownSlots
        .map((s) => s.transportDocument)
        .filter(Boolean);
      const myOffers = await this.prisma.queueOffer.findMany({
        where: {
          transportRequestId,
          driverUserId: actor.id,
          status: QueueOfferStatus.PENDING,
        },
        include: {
          slot: { select: { id: true, slotIndex: true } },
          vehicle: {
            select: { id: true, plateNumber: true, vehicleType: true },
          },
        },
      });

      return {
        id: request.id,
        requestNumber: request.requestNumber,
        caseNumber: request.caseNumber,
        status: request.status,
        vehicleType: request.vehicleType,
        numberOfTrucks: request.numberOfTrucks,
        readyForQueue: request.readyForQueue,
        cargoName: request.cargoName,
        loadingLocation: request.loadingLocation,
        unloadingLocation: request.unloadingLocation,
        permit: request.permit
          ? {
              permitNumber: request.permit.permitNumber,
              status: request.permit.status,
              expiryDate: request.permit.expiryDate,
            }
          : null,
        openIndividualSlots: openCapacity,
        offers: myOffers,
        slots: ownSlots.map((s) => ({
          id: s.id,
          slotIndex: s.slotIndex,
          allocationSource: s.allocationSource,
          status: s.status,
          vehicleId: s.driverUserId === actor.id ? s.vehicleId : null,
          vehicle:
            s.driverUserId === actor.id
              ? s.vehicle
                ? { plateNumber: s.vehicle.plateNumber }
                : null
              : null,
          driverUser:
            s.driverUserId === actor.id
              ? s.driverUser
                ? { fullName: s.driverUser.fullName }
                : null
              : null,
          queueEntry:
            s.queueEntry && s.queueEntry.driverUserId === actor.id
              ? {
                  id: s.queueEntry.id,
                  status: s.queueEntry.status,
                  queueNumber: s.queueEntry.queueNumber,
                }
              : null,
          transportDocument:
            s.transportDocument && s.driverUserId === actor.id
              ? { documentNumber: s.transportDocument.documentNumber }
              : null,
          pendingOffer: s.queueOffers?.[0] ?? null,
        })),
        queueEntries: ownEntries.map((e) => ({
          id: e.id,
          queueNumber: e.queueNumber,
          status: e.status,
          vehicleId: e.vehicleId,
        })),
        documents: ownDocuments.map((d) =>
          d
            ? {
                id: d.id,
                documentNumber: d.documentNumber,
              }
            : null,
        ),
      };
    }

    return {
      ...request,
      slots: request.slots.map((s) => ({
        ...s,
        pendingOffer: s.queueOffers?.[0] ?? null,
      })),
    };
  }

  /** Company assigns one of its fleet vehicles to a COMPANY allocation slot. */
  async assignCompanyVehicle(dto: AssignCompanyVehicleDto, actor: AuthUser) {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: dto.slotId },
      include: { transportRequest: true },
    });
    if (!slot) throw new NotFoundException('Slot not found');
    if (slot.allocationSource !== AllocationSource.COMPANY) {
      throw new BadRequestException('Slot is not a company allocation slot');
    }
    if (slot.status !== SlotStatus.PENDING_ASSIGNMENT) {
      throw new BadRequestException('Slot is not awaiting assignment');
    }

    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (slot.transportRequest.companyId !== actor.companyId) {
        throw new ForbiddenException('Access denied');
      }
    }

    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: dto.vehicleId, deletedAt: null },
    });
    if (!vehicle || vehicle.status !== VehicleStatus.ACTIVE) {
      throw new BadRequestException('Vehicle not available');
    }
    if (vehicle.companyId !== slot.transportRequest.companyId) {
      throw new BadRequestException(
        'Vehicle must belong to the requesting company',
      );
    }
    if (vehicle.vehicleType !== slot.transportRequest.vehicleType) {
      throw new BadRequestException('Vehicle type mismatch');
    }

    await this.assertVehicleFree(dto.vehicleId);

    const updated = await this.prisma.requestVehicleSlot.update({
      where: { id: slot.id },
      data: {
        vehicleId: dto.vehicleId,
        // Company vehicles skip preliminary; they go to field for final confirm.
        status: SlotStatus.PRELIMINARY,
        preliminaryAt: new Date(),
      },
    });

    await this.maybeMarkAssigned(slot.transportRequestId);
    await this.audit.log({
      action: AuditAction.ASSIGN,
      entityType: 'RequestVehicleSlot',
      entityId: slot.id,
      userId: actor.id,
      metadata: { vehicleId: dto.vehicleId },
    });

    return updated;
  }

  /** @deprecated Immediate join replaced by standing queue + offer accept. */
  async joinQueue(_dto: JoinQueueDto, _actor: AuthUser) {
    throw new BadRequestException(
      'Direct queue join is disabled. Enroll your vehicle in the type queue and accept a queue offer.',
    );
  }

  /** Soft reservation by individual carrier before arriving at the yard. */
  async preliminaryConfirm(dto: PreliminaryConfirmDto, actor: AuthUser) {
    if (
      actor.role !== Role.INDIVIDUAL_CARRIER &&
      actor.role !== Role.ADMIN
    ) {
      throw new ForbiddenException(
        'Only individual carriers can confirm preliminary allocation',
      );
    }

    const entry = await this.prisma.queueEntry.findUnique({
      where: { id: dto.queueEntryId },
      include: { slot: true },
    });
    if (!entry) throw new NotFoundException('Queue entry not found');
    if (entry.driverUserId !== actor.id && actor.role !== Role.ADMIN) {
      throw new ForbiddenException('Access denied');
    }
    if (entry.status !== QueueEntryStatus.CALLED) {
      throw new BadRequestException('Queue entry is not in CALLED status');
    }
    if (!entry.slotId) {
      throw new BadRequestException('Queue entry has no assigned slot');
    }
    if (entry.slot?.allocationSource === AllocationSource.COMPANY) {
      throw new BadRequestException(
        'Company slots cannot be preliminary-confirmed via the individual queue',
      );
    }

    const [slot] = await this.prisma.$transaction([
      this.prisma.requestVehicleSlot.update({
        where: { id: entry.slotId },
        data: {
          status: SlotStatus.PRELIMINARY,
          preliminaryAt: new Date(),
        },
      }),
      this.prisma.queueEntry.update({
        where: { id: entry.id },
        data: { status: QueueEntryStatus.WAITING }, // waiting for final field confirm
      }),
    ]);

    await this.maybeMarkAssigned(entry.transportRequestId);
    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'RequestVehicleSlot',
      entityId: entry.slotId,
      userId: actor.id,
      metadata: { stage: 'PRELIMINARY' },
    });
    await this.timeline.record({
      transportRequestId: entry.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_PRELIMINARY,
      title: 'Preliminary confirmed',
      body: `Queue entry #${entry.queueNumber} preliminary confirmed`,
      actorUserId: actor.id,
      metadata: {
        queueEntryId: entry.id,
        slotId: entry.slotId,
      },
    });

    if (entry.vehicleId) {
      await this.vehicleHistory.recordEvent({
        vehicleId: entry.vehicleId,
        eventType: VehicleHistoryEventType.PRELIMINARY_CONFIRMED,
        eventTitle: 'Preliminary queue confirmation',
        transportRequestId: entry.transportRequestId,
        queueEntryId: entry.id,
        actorUserId: actor.id,
      });
    }

    return slot;
  }

  /** Cancel after preliminary (tracked); not allowed after final confirmation. */
  async cancelPreliminary(queueEntryId: string, actor: AuthUser) {
    const entry = await this.prisma.queueEntry.findUnique({
      where: { id: queueEntryId },
      include: { slot: true },
    });
    if (!entry) throw new NotFoundException('Queue entry not found');

    const allowed =
      actor.role === Role.ADMIN ||
      actor.role === Role.CONTROLLER ||
      actor.role === Role.SUPERVISOR ||
      (actor.role === Role.INDIVIDUAL_CARRIER &&
        entry.driverUserId === actor.id);
    if (!allowed) {
      throw new ForbiddenException('Access denied');
    }
    if (
      entry.slot?.status === SlotStatus.FINAL_CONFIRMED ||
      entry.slot?.status === SlotStatus.READY_FOR_LOADING ||
      entry.slot?.status === SlotStatus.DOCUMENT_ISSUED
    ) {
      throw new BadRequestException(
        'Cannot cancel after final field confirmation',
      );
    }

    const now = new Date();
    const preliminaryAt = entry.slot?.preliminaryAt ?? null;
    const gapSeconds =
      preliminaryAt != null
        ? Math.max(
            0,
            Math.floor((now.getTime() - preliminaryAt.getTime()) / 1000),
          )
        : null;
    const vehicleId = entry.vehicleId ?? entry.slot?.vehicleId ?? null;

    await this.prisma.$transaction(async (tx) => {
      await tx.queueEntry.update({
        where: { id: entry.id },
        data: {
          status: QueueEntryStatus.CANCELLED,
          cancelledAt: now,
          cancelCount: { increment: 1 },
          slotId: null,
        },
      });

      if (entry.slotId) {
        await tx.requestVehicleSlot.update({
          where: { id: entry.slotId },
          data: {
            status: SlotStatus.PENDING_ASSIGNMENT,
            vehicleId: null,
            driverUserId: null,
            preliminaryAt: null,
            cancelledAt: now,
          },
        });
      }

      if (vehicleId) {
        await tx.vehicleQueueCancellation.create({
          data: {
            vehicleId,
            transportRequestId: entry.transportRequestId,
            queueEntryId: entry.id,
            preliminaryAt,
            cancelledAt: now,
            gapSeconds,
            actorUserId: actor.id,
          },
        });
        await tx.vehicle.update({
          where: { id: vehicleId },
          data: {
            queueCancelCount: { increment: 1 },
            lastQueueCancelAt: now,
            // Minimal requeue: back of standing line
            queuePositionAt: now,
          },
        });
      }
    });

    await this.offers.openOffersForRequest(entry.transportRequestId, actor.id);
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'QueueEntry',
      entityId: entry.id,
      userId: actor.id,
      metadata: { cancelled: true, gapSeconds, vehicleId },
    });
    await this.timeline.record({
      transportRequestId: entry.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_CANCELLED,
      title: 'Preliminary cancelled',
      body: `Queue entry #${entry.queueNumber} cancelled`,
      actorUserId: actor.id,
      metadata: {
        queueEntryId: entry.id,
        slotId: entry.slotId,
        gapSeconds,
        vehicleId,
      },
    });
    if (vehicleId) {
      await this.vehicleHistory.recordEvent({
        vehicleId,
        eventType: VehicleHistoryEventType.QUEUE_CANCELLED,
        eventTitle: 'Preliminary queue entry cancelled',
        transportRequestId: entry.transportRequestId,
        queueEntryId: entry.id,
        actorUserId: actor.id,
      });
    }
    if (entry.driverUserId) {
      await this.notifications.notify(
        entry.driverUserId,
        'Queue cancelled',
        `Your queue entry #${entry.queueNumber} was cancelled`,
        `/queue/${entry.transportRequestId}`,
        {
          type: 'QUEUE_CANCELLED',
          queueEntryId: entry.id,
          transportRequestId: entry.transportRequestId,
        },
      );
    }

    return { cancelled: true, gapSeconds };
  }

  /**
   * Field/yard officer verifies physical arrival.
   * Creates a PREPARED transport document (Phase 07 hybrid), then advances slot.
   */
  async finalConfirm(dto: FinalConfirmDto, actor: AuthUser) {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: dto.slotId },
      include: {
        transportRequest: { include: { permit: true } },
        vehicle: true,
        driverUser: true,
        queueEntry: true,
      },
    });
    if (!slot) throw new NotFoundException('Slot not found');
    if (slot.status !== SlotStatus.PRELIMINARY) {
      throw new BadRequestException(
        'Slot must be in PRELIMINARY status for final confirmation',
      );
    }
    if (!slot.vehicleId) {
      throw new BadRequestException('Slot has no vehicle assigned');
    }
    if (!slot.transportRequest.permit) {
      throw new BadRequestException('Permit not found for request');
    }

    const document = await this.documents.createPreparedFromSlot(
      slot.id,
      actor.id,
    );

    const confirmed = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.requestVehicleSlot.update({
        where: { id: slot.id },
        data: {
          status: SlotStatus.DOCUMENT_ISSUED,
          finalConfirmedAt: new Date(),
        },
      });

      if (slot.queueEntry) {
        await tx.queueEntry.update({
          where: { id: slot.queueEntry.id },
          data: {
            status: QueueEntryStatus.DOCUMENT_ISSUED,
          },
        });
      }

      return updated;
    });

    await this.timeline.record({
      transportRequestId: slot.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_FINAL,
      title: 'Final confirmation',
      body: `Vehicle arrived; document ${document.documentNumber} prepared`,
      actorUserId: actor.id,
      metadata: {
        slotId: slot.id,
        documentNumber: document.documentNumber,
        documentId: document.id,
      },
    });

    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'RequestVehicleSlot',
      entityId: slot.id,
      userId: actor.id,
      metadata: {
        stage: 'FINAL',
        documentNumber: document.documentNumber,
        notes: dto.notes,
      },
    });

    await this.vehicleHistory.recordEvent({
      vehicleId: slot.vehicleId,
      eventType: VehicleHistoryEventType.FINAL_CONFIRMED,
      eventTitle: 'Final queue confirmation',
      transportRequestId: slot.transportRequestId,
      queueEntryId: slot.queueEntry?.id,
      transportDocumentId: document.id,
      actorUserId: actor.id,
    });

    await this.tryAutoComplete(slot.transportRequestId);
    await this.permitValidation
      .evaluateAndAdvance(slot.transportRequestId, actor.id)
      .catch(() => undefined);
    return { confirmed, document };
  }

  async markReadyForLoading(slotId: string, actor: AuthUser) {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: slotId },
      include: { queueEntry: true },
    });
    if (!slot) throw new NotFoundException('Slot not found');
    if (
      slot.status !== SlotStatus.DOCUMENT_ISSUED &&
      slot.status !== SlotStatus.FINAL_CONFIRMED
    ) {
      throw new BadRequestException(
        'Slot must be DOCUMENT_ISSUED (or legacy FINAL_CONFIRMED) before ready for loading',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const ready = await tx.requestVehicleSlot.update({
        where: { id: slotId },
        data: { status: SlotStatus.READY_FOR_LOADING },
      });

      if (
        slot.queueEntry &&
        slot.queueEntry.status !== QueueEntryStatus.COMPLETED &&
        slot.queueEntry.status !== QueueEntryStatus.CANCELLED &&
        slot.queueEntry.status !== QueueEntryStatus.EXPIRED
      ) {
        await tx.queueEntry.update({
          where: { id: slot.queueEntry.id },
          data: {
            status: QueueEntryStatus.COMPLETED,
            completedAt: new Date(),
          },
        });
      }

      return ready;
    });

    await this.timeline.record({
      transportRequestId: slot.transportRequestId,
      eventType: CaseTimelineEventType.QUEUE_READY_FOR_LOADING,
      title: 'Ready for loading',
      body: `Slot ${slot.slotIndex} cleared for loading`,
      actorUserId: actor.id,
      metadata: { slotId, stage: 'READY_FOR_LOADING' },
    });

    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'RequestVehicleSlot',
      entityId: slotId,
      userId: actor.id,
      metadata: { stage: 'READY_FOR_LOADING' },
    });

    await this.vehicleHistory.recordEvent({
      vehicleId: slot.vehicleId!,
      eventType: VehicleHistoryEventType.READY_FOR_LOADING,
      eventTitle: 'Ready for loading',
      transportRequestId: slot.transportRequestId,
      queueEntryId: slot.queueEntry?.id,
      actorUserId: actor.id,
    });
    if (
      slot.queueEntry &&
      slot.queueEntry.status !== QueueEntryStatus.COMPLETED &&
      slot.queueEntry.status !== QueueEntryStatus.CANCELLED &&
      slot.queueEntry.status !== QueueEntryStatus.EXPIRED
    ) {
      await this.vehicleHistory.recordEvent({
        vehicleId: slot.vehicleId!,
        eventType: VehicleHistoryEventType.COMPLETED,
        eventTitle: 'Queue entry completed',
        transportRequestId: slot.transportRequestId,
        queueEntryId: slot.queueEntry.id,
        actorUserId: actor.id,
      });
    }

    await this.tryAutoComplete(slot.transportRequestId);
    await this.permitValidation
      .evaluateAndAdvance(slot.transportRequestId, actor.id)
      .catch(() => undefined);
    return updated;
  }

  async listVehicleCancellations(vehicleId: string, actor: AuthUser) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, deletedAt: null },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (
      actor.role === Role.INDIVIDUAL_CARRIER &&
      vehicle.ownerUserId !== actor.id
    ) {
      throw new ForbiddenException('Access denied');
    }

    const items = await this.prisma.vehicleQueueCancellation.findMany({
      where: { vehicleId },
      orderBy: { cancelledAt: 'desc' },
      take: 100,
    });
    return {
      vehicleId,
      queueCancelCount: vehicle.queueCancelCount,
      lastQueueCancelAt: vehicle.lastQueueCancelAt,
      items,
    };
  }

  async listCaseCancellations(transportRequestId: string, actor: AuthUser) {
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      throw new ForbiddenException('Access denied');
    }
    await this.access.assertCanViewCase(transportRequestId, actor);
    return this.prisma.vehicleQueueCancellation.findMany({
      where: { transportRequestId },
      orderBy: { cancelledAt: 'desc' },
      include: {
        vehicle: { select: { id: true, plateNumber: true, vehicleType: true } },
      },
    });
  }

  /** Supervisor/Admin override for hazardous / exception allocation. */
  async overrideAllocate(dto: OverrideAllocateDto, actor: AuthUser) {
    const overrideRoles: Role[] = [
      Role.ADMIN,
      Role.SUPERVISOR,
      Role.CONTROLLER,
    ];
    if (!overrideRoles.includes(actor.role as Role)) {
      throw new ForbiddenException('Override not allowed');
    }

    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: dto.slotId },
      include: { transportRequest: true },
    });
    if (!slot) throw new NotFoundException('Slot not found');

    await this.assertVehicleFree(dto.vehicleId, slot.id);
    if (dto.driverUserId) {
      await this.assertDriverFree(dto.driverUserId, slot.id);
    }

    const updated = await this.prisma.requestVehicleSlot.update({
      where: { id: slot.id },
      data: {
        vehicleId: dto.vehicleId,
        driverUserId: dto.driverUserId,
        status: SlotStatus.PRELIMINARY,
        preliminaryAt: new Date(),
      },
    });

    await this.audit.log({
      action: AuditAction.OVERRIDE,
      entityType: 'RequestVehicleSlot',
      entityId: slot.id,
      userId: actor.id,
      metadata: { reason: dto.reason, vehicleId: dto.vehicleId },
    });

    await this.maybeMarkAssigned(slot.transportRequestId);
    return updated;
  }

  async listDocuments(transportRequestId: string, actor: AuthUser) {
    if (actor.role === Role.DRIVER) {
      throw new ForbiddenException(
        'Company drivers cannot list individual queue documents',
      );
    }

    const docs = await this.prisma.transportDocument.findMany({
      where: { transportRequestId },
      include: {
        vehicle: true,
        permit: true,
        slot: true,
      },
      orderBy: { issuedAt: 'asc' },
    });

    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return docs.filter(
        (d) =>
          d.slot?.driverUserId === actor.id ||
          d.vehicle?.ownerUserId === actor.id,
      );
    }

    if (actor.role === Role.TRANSPORT_COMPANY) {
      const request = await this.prisma.transportRequest.findFirst({
        where: { id: transportRequestId, deletedAt: null },
        select: { companyId: true },
      });
      if (!request || request.companyId !== actor.companyId) {
        throw new ForbiddenException('Access denied');
      }
    }

    return docs;
  }

  async getDocument(id: string, actor: AuthUser) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
      include: {
        vehicle: true,
        permit: true,
        transportRequest: true,
        slot: true,
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    if (actor.role === Role.DRIVER) {
      throw new ForbiddenException('Access denied');
    }

    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      const owned =
        doc.slot?.driverUserId === actor.id ||
        doc.vehicle?.ownerUserId === actor.id;
      if (!owned) throw new ForbiddenException('Access denied');
    }

    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      doc.transportRequest.companyId !== actor.companyId
    ) {
      throw new ForbiddenException('Access denied');
    }

    return doc;
  }

  /** Admin/Controller regeneration — VOID previous + create new PREPARED. */
  async regenerateDocument(slotId: string, actor: AuthUser) {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: slotId },
      include: {
        transportRequest: { include: { permit: true } },
        vehicle: true,
        driverUser: true,
        transportDocument: true,
      },
    });
    if (!slot?.transportDocument) {
      throw new BadRequestException('No document to regenerate');
    }
    if (!slot.transportRequest.permit || !slot.vehicleId) {
      throw new BadRequestException('Missing permit or vehicle');
    }

    const previousNumber = slot.transportDocument.documentNumber;
    await this.documents.transition(
      slot.transportDocument.id,
      TransportDocumentStatus.VOID,
      actor.id,
      { reason: 'Regenerated by operations' },
    );

    // Slot may no longer be PRELIMINARY — create replacement directly
    const docNumber = await this.documents.nextDocumentNumber();
    const weightPerTruck =
      Number(slot.transportRequest.weightTons) /
      slot.transportRequest.numberOfTrucks;
    const document = await this.prisma.transportDocument.create({
      data: {
        documentNumber: docNumber,
        status: TransportDocumentStatus.PREPARED,
        transportRequestId: slot.transportRequestId,
        permitId: slot.transportRequest.permit.id,
        slotId: slot.id,
        vehicleId: slot.vehicleId,
        trailerId: null,
        driverUserId: slot.driverUserId,
        driverName: slot.driverUser?.fullName ?? null,
        companyId: slot.transportRequest.companyId,
        cargoCategoryId: slot.transportRequest.cargoCategoryId,
        origin: slot.transportRequest.loadingLocation,
        destination: slot.transportRequest.unloadingLocation,
        loadingLocation: slot.transportRequest.loadingLocation,
        unloadingLocation: slot.transportRequest.unloadingLocation,
        weightTons: weightPerTruck,
        cargoName: slot.transportRequest.cargoName,
        issuedById: actor.id,
      },
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportDocument',
      entityId: document.id,
      userId: actor.id,
      metadata: { regeneratedFrom: previousNumber, status: 'PREPARED' },
    });

    await this.permitValidation
      .evaluateAndAdvance(slot.transportRequestId, actor.id)
      .catch(() => undefined);

    return document;
  }

  private async assertVehicleFree(vehicleId: string, excludeSlotId?: string) {
    // Prevent the same vehicle from holding multiple active slots concurrently.
    const active = await this.prisma.requestVehicleSlot.findFirst({
      where: {
        vehicleId,
        status: { in: ACTIVE_SLOT },
        ...(excludeSlotId ? { NOT: { id: excludeSlotId } } : {}),
      },
    });
    if (active) {
      throw new BadRequestException(
        'Vehicle is already assigned to an active transport slot',
      );
    }
  }

  private async assertDriverFree(driverUserId: string, excludeSlotId?: string) {
    const active = await this.prisma.requestVehicleSlot.findFirst({
      where: {
        driverUserId,
        status: { in: ACTIVE_SLOT },
        ...(excludeSlotId ? { NOT: { id: excludeSlotId } } : {}),
      },
    });
    if (active) {
      throw new BadRequestException(
        'Driver already has an active transport slot',
      );
    }
  }

  private async maybeMarkAssigned(transportRequestId: string) {
    const slots = await this.prisma.requestVehicleSlot.findMany({
      where: { transportRequestId },
    });
    const allTouched = slots.every(
      (s) => s.status !== SlotStatus.PENDING_ASSIGNMENT || s.vehicleId,
    );
    if (allTouched && slots.length) {
      await this.prisma.transportRequest.updateMany({
        where: {
          id: transportRequestId,
          status: TransportRequestStatus.APPROVED,
        },
        data: { status: TransportRequestStatus.ASSIGNED },
      });
    }
  }

  private async tryAutoComplete(transportRequestId: string) {
    // Auto-complete when every slot has reached final+ or was cancelled.
    const slots = await this.prisma.requestVehicleSlot.findMany({
      where: { transportRequestId },
    });
    const doneStatuses: SlotStatus[] = [
      SlotStatus.FINAL_CONFIRMED,
      SlotStatus.READY_FOR_LOADING,
      SlotStatus.DOCUMENT_ISSUED,
      SlotStatus.CANCELLED,
    ];
    const allDone = slots.every((s) => doneStatuses.includes(s.status));
    const anyDone = slots.some(
      (s) =>
        s.status === SlotStatus.FINAL_CONFIRMED ||
        s.status === SlotStatus.READY_FOR_LOADING ||
        s.status === SlotStatus.DOCUMENT_ISSUED,
    );
    if (allDone && anyDone) {
      await this.prisma.transportRequest.update({
        where: { id: transportRequestId },
        data: { status: TransportRequestStatus.COMPLETED },
      });
      const usedAt = new Date();
      const usedPermits = await this.prisma.permit.updateMany({
        where: {
          transportRequestId,
          status: {
            notIn: [
              PermitStatus.USED,
              PermitStatus.EXPIRED,
              PermitStatus.REVOKED,
              PermitStatus.CANCELLED,
            ],
          },
        },
        data: {
          status: PermitStatus.USED,
          usedAt,
          completedAt: usedAt,
        },
      });
      if (usedPermits.count > 0) {
        await this.vehicleHistory.recordForCaseVehicles(transportRequestId, {
          eventType: VehicleHistoryEventType.PERMIT_USED,
          eventTitle: 'Permit used',
          occurredAt: usedAt,
        });
      }
      await this.documents
        .completeForRequest(transportRequestId)
        .catch(() => undefined);
    }
  }

  private async nextDocumentNumber() {
    const count = await this.prisma.transportDocument.count();
    const year = new Date().getFullYear();
    return `TD-${year}-${String(count + 1).padStart(6, '0')}`;
  }
}

import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import {
  AllocationLineStatus,
  AllocationSource,
  AuditAction,
  CaseAllocationStatus,
  CaseTimelineEventType,
  Prisma,
  Role,
  SlotStatus,
  TransportRequestStatus,
  VehicleHistoryEventType,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { TransportCaseCapacityService } from '../transport-requests/transport-case-capacity.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { AllocationValidationService } from './allocation-validation.service';
import { AllocationRecommendationService } from './allocation-recommendation.service';
import { AllocationCapacityService } from './allocation-capacity.service';
import {
  CancelAllocationDto,
  UpdateAllocationLineDto,
} from './dto/allocation.dto';
import { QueueOfferService } from '../queue/queue-offer.service';
import { PermitValidationService } from '../permits/permit-validation.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';

const lineInclude = {
  vehicle: {
    include: { trailer: true },
  },
  trailer: true,
  driverUser: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      licenseNumber: true,
    },
  },
  slot: true,
  allocatedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.VehicleAllocationInclude;

@Injectable()
export class AllocationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly validation: AllocationValidationService,
    private readonly recommendations: AllocationRecommendationService,
    private readonly capacity: AllocationCapacityService,
    private readonly caseCapacity: TransportCaseCapacityService,
    @Inject(forwardRef(() => QueueOfferService))
    private readonly queueOffers: QueueOfferService,
    @Inject(forwardRef(() => PermitValidationService))
    private readonly permitValidation: PermitValidationService,
    private readonly vehicleHistory: VehicleHistoryService,
  ) {}

  async getWorkspace(transportRequestId: string, actor: AuthUser) {
    const request = await this.loadCase(transportRequestId, actor);
    const lines = await this.prisma.vehicleAllocation.findMany({
      where: {
        transportRequestId,
        status: { not: AllocationLineStatus.CANCELLED },
      },
      include: lineInclude,
      orderBy: { lineIndex: 'asc' },
    });

    const capacity = this.capacity.summarize({
      weightTons: Number(request.weightTons),
      numberOfTrucks: request.numberOfTrucks,
      companyLineCount: lines.length,
      lines: lines.map((l) => ({
        capacityTons: l.capacityTons ? Number(l.capacityTons) : null,
        vehicleMaxCargoWeightTons: l.vehicle?.maxCargoWeightTons
          ? Number(l.vehicle.maxCargoWeightTons)
          : null,
        vehicleCapacityTons: l.vehicle?.capacityTons
          ? Number(l.vehicle.capacityTons)
          : null,
        vehicleType: l.vehicle?.vehicleType ?? request.vehicleType,
      })),
    });

    const warnings: string[] = [];
    if (!capacity.covered && lines.some((l) => l.vehicleId)) {
      warnings.push(
        `Allocated capacity (${capacity.allocatedCapacityTons}t) is below company share (${capacity.companyShareTons}t)`,
      );
    }
    for (const line of lines) {
      if (
        line.vehicle?.vehicleType === VehicleType.TRACTOR_HEAD &&
        !line.trailerId
      ) {
        warnings.push(`Line ${line.lineIndex}: tractor head requires a trailer`);
      }
      if (line.vehicleId && !line.driverUserId) {
        warnings.push(`Line ${line.lineIndex}: driver not assigned`);
      }
    }

    const timeline = await this.prisma.transportCaseTimelineEvent.findMany({
      where: {
        transportRequestId,
        eventType: {
          in: [
            CaseTimelineEventType.ALLOCATION_STARTED,
            CaseTimelineEventType.VEHICLE_ASSIGNED,
            CaseTimelineEventType.TRAILER_ASSIGNED,
            CaseTimelineEventType.DRIVER_ASSIGNED,
            CaseTimelineEventType.ALLOCATION_UPDATED,
            CaseTimelineEventType.ALLOCATION_CONFIRMED,
            CaseTimelineEventType.ALLOCATION_CANCELLED,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        actorUser: { select: { id: true, fullName: true, role: true } },
      },
    });

    return {
      case: {
        id: request.id,
        caseNumber: request.caseNumber,
        requestNumber: request.requestNumber,
        status: request.status,
        companyId: request.companyId,
        companyName: request.company.name,
        cargoName: request.cargoName,
        cargoCategory: request.cargoCategory,
        weightTons: Number(request.weightTons),
        vehicleType: request.vehicleType,
        numberOfTrucks: request.numberOfTrucks,
        pickupLocation: request.pickupLocation,
        destination: request.destination,
        allocationStatus: request.allocationStatus,
        readyForQueue: request.readyForQueue,
        allocationConfirmedAt: request.allocationConfirmedAt,
      },
      lines,
      capacity,
      warnings,
      timeline,
    };
  }

  async getRecommendations(transportRequestId: string, actor: AuthUser) {
    const request = await this.loadCase(transportRequestId, actor);
    return this.recommendations.recommend({
      transportRequestId,
      companyId: request.companyId,
      cargoCategoryId: request.cargoCategoryId,
      vehicleType: request.vehicleType,
      weightTons: Number(request.weightTons),
    });
  }

  async getHistory(transportRequestId: string, actor: AuthUser) {
    await this.loadCase(transportRequestId, actor);
    return this.prisma.vehicleAllocationHistory.findMany({
      where: { transportRequestId },
      orderBy: { createdAt: 'desc' },
      include: {
        actorUser: { select: { id: true, fullName: true, role: true } },
        allocation: { select: { id: true, lineIndex: true, status: true } },
      },
    });
  }

  async addLine(transportRequestId: string, actor: AuthUser) {
    const request = await this.loadCase(transportRequestId, actor);
    this.validation.assertCaseAllocatable(request.status);
    this.validation.assertCanMutatePlan(request.allocationStatus);

    const unboundSlot = await this.prisma.requestVehicleSlot.findFirst({
      where: {
        transportRequestId,
        allocationSource: AllocationSource.COMPANY,
        vehicleAllocation: null,
      },
      orderBy: { slotIndex: 'asc' },
    });
    if (!unboundSlot) {
      throw new BadRequestException(
        'No unbound COMPANY slot available for a new allocation line',
      );
    }

    const maxIndex = await this.prisma.vehicleAllocation.aggregate({
      where: { transportRequestId },
      _max: { lineIndex: true },
    });

    const line = await this.prisma.vehicleAllocation.create({
      data: {
        transportRequestId,
        slotId: unboundSlot.id,
        lineIndex: (maxIndex._max.lineIndex ?? 0) + 1,
        status: AllocationLineStatus.WAITING,
      },
      include: lineInclude,
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'VehicleAllocation',
      entityId: line.id,
      userId: actor.id,
    });

    return line;
  }

  async dashboard(actor: AuthUser) {
    const companyFilter =
      actor.role === Role.TRANSPORT_COMPANY && actor.companyId
        ? { companyId: actor.companyId }
        : {};

    const [
      waiting,
      partial,
      fully,
      confirmed,
      cancelled,
      recent,
    ] = await Promise.all([
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          allocationStatus: CaseAllocationStatus.WAITING,
          status: {
            in: [
              TransportRequestStatus.APPROVED,
              TransportRequestStatus.ASSIGNED,
            ],
          },
          ...companyFilter,
        },
      }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          allocationStatus: CaseAllocationStatus.PARTIALLY_ALLOCATED,
          ...companyFilter,
        },
      }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          allocationStatus: CaseAllocationStatus.FULLY_ALLOCATED,
          ...companyFilter,
        },
      }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          allocationStatus: CaseAllocationStatus.CONFIRMED,
          ...companyFilter,
        },
      }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          allocationStatus: CaseAllocationStatus.CANCELLED,
          ...companyFilter,
        },
      }),
      this.prisma.transportRequest.findMany({
        where: {
          deletedAt: null,
          status: {
            in: [
              TransportRequestStatus.APPROVED,
              TransportRequestStatus.ASSIGNED,
            ],
          },
          allocationStatus: {
            in: [
              CaseAllocationStatus.WAITING,
              CaseAllocationStatus.PARTIALLY_ALLOCATED,
              CaseAllocationStatus.FULLY_ALLOCATED,
              CaseAllocationStatus.CONFIRMED,
            ],
          },
          ...companyFilter,
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          caseNumber: true,
          requestNumber: true,
          status: true,
          allocationStatus: true,
          readyForQueue: true,
          weightTons: true,
          vehicleType: true,
          numberOfTrucks: true,
          company: { select: { id: true, name: true } },
          updatedAt: true,
        },
      }),
    ]);

    return {
      kpis: {
        waiting,
        partiallyAllocated: partial,
        fullyAllocated: fully,
        confirmed,
        cancelled,
        readyForQueue: await this.prisma.transportRequest.count({
          where: {
            deletedAt: null,
            readyForQueue: true,
            status: {
              in: [
                TransportRequestStatus.APPROVED,
                TransportRequestStatus.ASSIGNED,
              ],
            },
            ...companyFilter,
          },
        }),
      },
      recentCases: recent.map((c) => ({
        ...c,
        weightTons: Number(c.weightTons),
      })),
    };
  }

  async updateLine(
    allocationId: string,
    dto: UpdateAllocationLineDto,
    actor: AuthUser,
  ) {
    const allocation = await this.prisma.vehicleAllocation.findUnique({
      where: { id: allocationId },
      include: {
        transportRequest: { include: { cargoCategory: true } },
        vehicle: true,
      },
    });
    if (!allocation) throw new NotFoundException('Allocation line not found');

    const request = allocation.transportRequest;
    const companyId = this.companyIdForAllocation(request);
    this.validation.assertActorAccess(actor, companyId);
    this.validation.assertCaseAllocatable(request.status);
    this.validation.assertCanMutatePlan(request.allocationStatus);
    if (allocation.status === AllocationLineStatus.CANCELLED) {
      throw new BadRequestException('Allocation line is cancelled');
    }
    if (allocation.status === AllocationLineStatus.CONFIRMED) {
      throw new BadRequestException('Confirmed lines cannot be edited');
    }

    const siblings = await this.prisma.vehicleAllocation.findMany({
      where: { transportRequestId: request.id },
    });

    const nextVehicleId =
      dto.vehicleId !== undefined ? dto.vehicleId : allocation.vehicleId;
    const nextTrailerId =
      dto.trailerId !== undefined ? dto.trailerId : allocation.trailerId;
    const nextDriverId =
      dto.driverUserId !== undefined
        ? dto.driverUserId
        : allocation.driverUserId;

    this.validation.assertNoDuplicatesInPlan({
      lines: siblings,
      currentId: allocation.id,
      vehicleId: nextVehicleId,
      trailerId: nextTrailerId,
      driverUserId: nextDriverId,
    });

    let vehicle = allocation.vehicle;
    let capacityTons: number | null = allocation.capacityTons
      ? Number(allocation.capacityTons)
      : null;

    if (nextVehicleId) {
      vehicle = await this.validation.assertVehicleUsable({
        vehicleId: nextVehicleId,
        caseCompanyId: companyId,
        cargoCategoryId: request.cargoCategoryId,
        weightTons: Number(request.weightTons),
        excludeAllocationId: allocation.id,
        excludeSlotId: allocation.slotId,
        trailerId: nextTrailerId,
      });
      capacityTons =
        Number(vehicle.maxCargoWeightTons ?? 0) ||
        Number(vehicle.capacityTons ?? 0) ||
        this.caseCapacity.typicalCapacity(vehicle.vehicleType);
    }

    if (nextVehicleId && vehicle) {
      this.validation.assertCompositionRules({
        vehicleType: vehicle.vehicleType,
        supportsTrailer: vehicle.supportsTrailer,
        trailerId: nextTrailerId,
      });
    }

    if (nextTrailerId) {
      if (!nextVehicleId || !vehicle) {
        throw new BadRequestException('Assign a vehicle before a trailer');
      }
      await this.validation.assertTrailerUsable({
        trailerId: nextTrailerId,
        vehicleId: nextVehicleId,
        vehicleType: vehicle.vehicleType,
        supportsTrailer: vehicle.supportsTrailer,
        supportsSemiTrailer: vehicle.supportsSemiTrailer,
        excludeAllocationId: allocation.id,
      });
    }

    if (nextDriverId) {
      await this.validation.assertDriverUsable({
        driverUserId: nextDriverId,
        caseCompanyId: companyId,
        actor,
        excludeAllocationId: allocation.id,
        excludeSlotId: allocation.slotId,
      });
    }

    const requiresTrailer = this.validation.requiresTrailer(
      vehicle?.vehicleType,
    );
    const complete = this.validation.lineIsComplete({
      vehicleId: nextVehicleId,
      driverUserId: nextDriverId,
      trailerId: nextTrailerId,
      vehicleType: vehicle?.vehicleType,
      requiresTrailer,
    });

    const previous = {
      vehicleId: allocation.vehicleId,
      trailerId: allocation.trailerId,
      driverUserId: allocation.driverUserId,
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const line = await tx.vehicleAllocation.update({
        where: { id: allocation.id },
        data: {
          vehicleId: nextVehicleId ?? null,
          trailerId: nextTrailerId ?? null,
          driverUserId: nextDriverId ?? null,
          capacityTons: capacityTons,
          notes: dto.notes !== undefined ? dto.notes : allocation.notes,
          status: complete
            ? AllocationLineStatus.ASSIGNED
            : nextVehicleId || nextDriverId || nextTrailerId
              ? AllocationLineStatus.ASSIGNED
              : AllocationLineStatus.WAITING,
          allocatedAt: nextVehicleId || nextDriverId ? new Date() : null,
          allocatedById: actor.id,
        },
        include: lineInclude,
      });

      await tx.vehicleAllocationHistory.create({
        data: {
          transportRequestId: request.id,
          allocationId: allocation.id,
          previousVehicleId: previous.vehicleId,
          newVehicleId: nextVehicleId ?? null,
          previousTrailerId: previous.trailerId,
          newTrailerId: nextTrailerId ?? null,
          previousDriverId: previous.driverUserId,
          newDriverId: nextDriverId ?? null,
          reason: dto.reason ?? 'Allocation line updated',
          actorUserId: actor.id,
        },
      });

      await this.recomputeAllocationStatus(tx, request.id);
      return line;
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'VehicleAllocation',
      entityId: allocation.id,
      userId: actor.id,
      metadata: {
        previous,
        next: {
          vehicleId: nextVehicleId,
          trailerId: nextTrailerId,
          driverUserId: nextDriverId,
        },
      },
    });

    if (nextVehicleId && nextVehicleId !== previous.vehicleId) {
      await this.timeline.record({
        transportRequestId: request.id,
        eventType: CaseTimelineEventType.VEHICLE_ASSIGNED,
        title: 'Vehicle assigned',
        body: `Line ${allocation.lineIndex} vehicle updated`,
        actorUserId: actor.id,
        metadata: { allocationId: allocation.id, vehicleId: nextVehicleId },
      });
      await this.vehicleHistory.recordEvent({
        vehicleId: nextVehicleId,
        eventType: previous.vehicleId
          ? VehicleHistoryEventType.REPLACED
          : VehicleHistoryEventType.ALLOCATED,
        eventTitle: previous.vehicleId
          ? 'Vehicle replaced on allocation'
          : 'Vehicle allocated',
        transportRequestId: request.id,
        allocationId: allocation.id,
        actorUserId: actor.id,
        referenceType: 'VehicleAllocation',
        referenceId: allocation.id,
        metadata: {
          previousVehicleId: previous.vehicleId,
          lineIndex: allocation.lineIndex,
        },
      });
      if (previous.vehicleId) {
        await this.vehicleHistory.recordEvent({
          vehicleId: previous.vehicleId,
          eventType: VehicleHistoryEventType.REMOVED,
          eventTitle: 'Vehicle removed from allocation',
          transportRequestId: request.id,
          allocationId: allocation.id,
          actorUserId: actor.id,
          referenceType: 'VehicleAllocation',
          referenceId: allocation.id,
          metadata: { replacedBy: nextVehicleId },
        });
      }
    }
    if (nextTrailerId && nextTrailerId !== previous.trailerId) {
      await this.timeline.record({
        transportRequestId: request.id,
        eventType: CaseTimelineEventType.TRAILER_ASSIGNED,
        title: 'Trailer assigned',
        body: `Line ${allocation.lineIndex} trailer updated`,
        actorUserId: actor.id,
        metadata: { allocationId: allocation.id, trailerId: nextTrailerId },
      });
    }
    if (nextDriverId && nextDriverId !== previous.driverUserId) {
      await this.timeline.record({
        transportRequestId: request.id,
        eventType: CaseTimelineEventType.DRIVER_ASSIGNED,
        title: 'Driver assigned',
        body: `Line ${allocation.lineIndex} driver updated`,
        actorUserId: actor.id,
        metadata: { allocationId: allocation.id, driverUserId: nextDriverId },
      });
    }
    await this.timeline.record({
      transportRequestId: request.id,
      eventType: CaseTimelineEventType.ALLOCATION_UPDATED,
      title: 'Allocation updated',
      body: `Line ${allocation.lineIndex} updated`,
      actorUserId: actor.id,
      metadata: { allocationId: allocation.id },
    });

    return updated;
  }

  async cancelLine(allocationId: string, actor: AuthUser, reason?: string) {
    const allocation = await this.prisma.vehicleAllocation.findUnique({
      where: { id: allocationId },
      include: { transportRequest: true },
    });
    if (!allocation) throw new NotFoundException('Allocation line not found');
    this.validation.assertActorAccess(
      actor,
      this.companyIdForAllocation(allocation.transportRequest),
    );
    this.validation.assertCanMutatePlan(
      allocation.transportRequest.allocationStatus,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      const line = await tx.vehicleAllocation.update({
        where: { id: allocationId },
        data: {
          status: AllocationLineStatus.CANCELLED,
          vehicleId: null,
          trailerId: null,
          driverUserId: null,
          capacityTons: null,
        },
        include: lineInclude,
      });
      await tx.vehicleAllocationHistory.create({
        data: {
          transportRequestId: allocation.transportRequestId,
          allocationId,
          previousVehicleId: allocation.vehicleId,
          previousTrailerId: allocation.trailerId,
          previousDriverId: allocation.driverUserId,
          reason: reason ?? 'Line cancelled',
          actorUserId: actor.id,
        },
      });
      await this.recomputeAllocationStatus(tx, allocation.transportRequestId);
      return line;
    });

    await this.audit.log({
      action: AuditAction.DELETE,
      entityType: 'VehicleAllocation',
      entityId: allocationId,
      userId: actor.id,
      metadata: { reason },
    });

    if (allocation.vehicleId) {
      await this.vehicleHistory.recordEvent({
        vehicleId: allocation.vehicleId,
        eventType: VehicleHistoryEventType.CANCELLED,
        eventTitle: 'Allocation line cancelled',
        eventDescription: reason,
        transportRequestId: allocation.transportRequestId,
        allocationId,
        actorUserId: actor.id,
        referenceType: 'VehicleAllocation',
        referenceId: allocationId,
      });
    }

    return updated;
  }

  async confirmLine(allocationId: string, actor: AuthUser) {
    const allocation = await this.prisma.vehicleAllocation.findUnique({
      where: { id: allocationId },
      include: { transportRequest: true, vehicle: true },
    });
    if (!allocation) throw new NotFoundException('Allocation line not found');
    this.validation.assertActorAccess(
      actor,
      this.companyIdForAllocation(allocation.transportRequest),
    );
    this.validation.assertCaseAllocatable(allocation.transportRequest.status);
    this.validation.assertCanMutatePlan(
      allocation.transportRequest.allocationStatus,
    );

    const requiresTrailer = this.validation.requiresTrailer(
      allocation.vehicle?.vehicleType,
    );
    if (
      !this.validation.lineIsComplete({
        vehicleId: allocation.vehicleId,
        driverUserId: allocation.driverUserId,
        trailerId: allocation.trailerId,
        vehicleType: allocation.vehicle?.vehicleType,
        requiresTrailer,
      })
    ) {
      throw new BadRequestException(
        'Line must have vehicle, driver, and required trailer before confirm',
      );
    }

    return this.prisma.vehicleAllocation.update({
      where: { id: allocationId },
      data: { status: AllocationLineStatus.CONFIRMED },
      include: lineInclude,
    }).then(async (line) => {
      if (line.vehicleId) {
        await this.vehicleHistory.recordEvent({
          vehicleId: line.vehicleId,
          eventType: VehicleHistoryEventType.CONFIRMED,
          eventTitle: 'Allocation line confirmed',
          transportRequestId: allocation.transportRequestId,
          allocationId,
          actorUserId: actor.id,
          referenceType: 'VehicleAllocation',
          referenceId: allocationId,
        });
      }
      return line;
    });
  }

  async confirmPlan(transportRequestId: string, actor: AuthUser) {
    const request = await this.loadCase(transportRequestId, actor);
    this.validation.assertCaseAllocatable(request.status);
    if (request.allocationStatus === CaseAllocationStatus.CONFIRMED) {
      throw new BadRequestException('Allocation already confirmed');
    }

    const lines = await this.prisma.vehicleAllocation.findMany({
      where: {
        transportRequestId,
        status: { not: AllocationLineStatus.CANCELLED },
      },
      include: { vehicle: true },
    });
    if (!lines.length) {
      throw new BadRequestException('No allocation lines to confirm');
    }
    if (request.allocationStatus !== CaseAllocationStatus.FULLY_ALLOCATED) {
      // Allow confirm when all lines are complete even if status lag
      const allComplete = lines.every((line) =>
        this.validation.lineIsComplete({
          vehicleId: line.vehicleId,
          driverUserId: line.driverUserId,
          trailerId: line.trailerId,
          vehicleType: line.vehicle?.vehicleType,
          requiresTrailer: this.validation.requiresTrailer(
            line.vehicle?.vehicleType,
          ),
        }),
      );
      if (!allComplete) {
        throw new BadRequestException(
          'Allocation must be FULLY_ALLOCATED before confirm',
        );
      }
    }

    for (const line of lines) {
      const requiresTrailer = this.validation.requiresTrailer(
        line.vehicle?.vehicleType,
      );
      if (
        !this.validation.lineIsComplete({
          vehicleId: line.vehicleId,
          driverUserId: line.driverUserId,
          trailerId: line.trailerId,
          vehicleType: line.vehicle?.vehicleType,
          requiresTrailer,
        })
      ) {
        throw new BadRequestException(
          `Line ${line.lineIndex} is incomplete (vehicle, driver, trailer)`,
        );
      }
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      for (const line of lines) {
        await tx.vehicleAllocation.update({
          where: { id: line.id },
          data: { status: AllocationLineStatus.CONFIRMED },
        });

        // Sync COMPANY slot to PRELIMINARY — documents still via queue finalConfirm
        await tx.requestVehicleSlot.update({
          where: { id: line.slotId },
          data: {
            vehicleId: line.vehicleId,
            driverUserId: line.driverUserId,
            status: SlotStatus.PRELIMINARY,
            preliminaryAt: now,
          },
        });

        if (line.trailerId && line.vehicleId) {
          await tx.trailer.updateMany({
            where: {
              id: line.trailerId,
              OR: [{ vehicleId: null }, { vehicleId: line.vehicleId }],
            },
            data: { vehicleId: line.vehicleId },
          });
        }
      }

      return tx.transportRequest.update({
        where: { id: transportRequestId },
        data: {
          allocationStatus: CaseAllocationStatus.CONFIRMED,
          readyForQueue: true,
          allocationConfirmedAt: now,
          allocationConfirmedById: actor.id,
        },
      });
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.ALLOCATION_CONFIRMED,
      title: 'Allocation confirmed',
      body: `${lines.length} company unit(s) confirmed; queue ready`,
      actorUserId: actor.id,
      metadata: { lineIds: lines.map((l) => l.id) },
    });

    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'TransportRequest',
      entityId: transportRequestId,
      userId: actor.id,
      metadata: { allocationConfirmed: true, lines: lines.length },
    });

    await this.vehicleHistory.recordForVehicles(
      lines.map((l) => l.vehicleId),
      {
        eventType: VehicleHistoryEventType.CONFIRMED,
        eventTitle: 'Allocation plan confirmed',
        transportRequestId,
        actorUserId: actor.id,
        referenceType: 'TransportRequest',
        referenceId: transportRequestId,
      },
    );

    await this.notifyAllocationConfirmed(request, lines, actor);

    await this.queueOffers.openOffersForRequest(transportRequestId, actor.id);

    await this.permitValidation
      .evaluateAndAdvance(transportRequestId, actor.id)
      .catch(() => undefined);

    return result;
  }

  async cancelPlan(
    transportRequestId: string,
    actor: AuthUser,
    dto?: CancelAllocationDto,
  ) {
    const request = await this.loadCase(transportRequestId, actor);
    if (request.allocationStatus === CaseAllocationStatus.COMPLETED) {
      throw new BadRequestException('Completed allocation cannot be cancelled');
    }
    if (request.readyForQueue) {
      const advanced = await this.prisma.requestVehicleSlot.count({
        where: {
          transportRequestId,
          allocationSource: AllocationSource.COMPANY,
          status: {
            in: [
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.DOCUMENT_ISSUED,
            ],
          },
        },
      });
      if (advanced > 0) {
        throw new BadRequestException(
          'Cannot cancel allocation after queue completion has started',
        );
      }
    }

    const clearedVehicleIds: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      const lines = await tx.vehicleAllocation.findMany({
        where: {
          transportRequestId,
          status: { not: AllocationLineStatus.CANCELLED },
        },
      });

      for (const line of lines) {
        if (line.vehicleId) clearedVehicleIds.push(line.vehicleId);
        await tx.vehicleAllocationHistory.create({
          data: {
            transportRequestId,
            allocationId: line.id,
            previousVehicleId: line.vehicleId,
            previousTrailerId: line.trailerId,
            previousDriverId: line.driverUserId,
            reason: dto?.reason ?? 'Plan cancelled',
            actorUserId: actor.id,
          },
        });
        await tx.vehicleAllocation.update({
          where: { id: line.id },
          data: {
            status: AllocationLineStatus.WAITING,
            vehicleId: null,
            trailerId: null,
            driverUserId: null,
            capacityTons: null,
            notes: null,
            allocatedAt: null,
            allocatedById: null,
          },
        });
        await tx.requestVehicleSlot.update({
          where: { id: line.slotId },
          data: {
            vehicleId: null,
            driverUserId: null,
            status: SlotStatus.PENDING_ASSIGNMENT,
            preliminaryAt: null,
          },
        });
      }

      await tx.transportRequest.update({
        where: { id: transportRequestId },
        data: {
          allocationStatus: CaseAllocationStatus.CANCELLED,
          readyForQueue: false,
          allocationConfirmedAt: null,
          allocationConfirmedById: null,
        },
      });
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.ALLOCATION_CANCELLED,
      title: 'Allocation cancelled',
      body: dto?.reason ?? 'Allocation plan cancelled',
      actorUserId: actor.id,
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportRequest',
      entityId: transportRequestId,
      userId: actor.id,
      metadata: { allocationCancelled: true, reason: dto?.reason },
    });

    await this.vehicleHistory.recordForVehicles(clearedVehicleIds, {
      eventType: VehicleHistoryEventType.CANCELLED,
      eventTitle: 'Allocation plan cancelled',
      eventDescription: dto?.reason,
      transportRequestId,
      actorUserId: actor.id,
      referenceType: 'TransportRequest',
      referenceId: transportRequestId,
    });

    return this.getWorkspace(transportRequestId, actor);
  }

  private async notifyAllocationConfirmed(
    request: {
      id: string;
      caseNumber: string;
      createdById: string | null;
      companyId: string;
    },
    lines: Array<{ driverUserId: string | null }>,
    actor: AuthUser,
  ) {
    const link = `/allocation/${request.id}`;
    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Allocation confirmed',
        `Case ${request.caseNumber} allocation confirmed. Queue is ready.`,
        link,
      );
    }

    for (const line of lines) {
      if (line.driverUserId) {
        await this.notifications.notify(
          line.driverUserId,
          'You were allocated',
          `You were assigned on case ${request.caseNumber}.`,
          link,
        );
      }
    }

    const controllers = await this.prisma.user.findMany({
      where: {
        role: { in: [Role.CONTROLLER, Role.SUPERVISOR] },
        deletedAt: null,
      },
      select: { id: true },
      take: 20,
    });
    for (const user of controllers) {
      if (user.id === actor.id) continue;
      await this.notifications.notify(
        user.id,
        'Allocation confirmed',
        `Case ${request.caseNumber} allocation was confirmed.`,
        link,
      );
    }
  }

  private async recomputeAllocationStatus(
    tx: Prisma.TransactionClient,
    transportRequestId: string,
  ) {
    const lines = await tx.vehicleAllocation.findMany({
      where: {
        transportRequestId,
        status: { not: AllocationLineStatus.CANCELLED },
      },
      include: { vehicle: true },
    });

    let next: CaseAllocationStatus = CaseAllocationStatus.WAITING;
    if (!lines.length) {
      next = CaseAllocationStatus.WAITING;
    } else {
      const completeCount = lines.filter((l) =>
        this.validation.lineIsComplete({
          vehicleId: l.vehicleId,
          driverUserId: l.driverUserId,
          trailerId: l.trailerId,
          vehicleType: l.vehicle?.vehicleType,
          requiresTrailer: this.validation.requiresTrailer(l.vehicle?.vehicleType),
        }),
      ).length;

      if (completeCount === 0) {
        const anyAssigned = lines.some(
          (l) => l.vehicleId || l.driverUserId || l.trailerId,
        );
        next = anyAssigned
          ? CaseAllocationStatus.PARTIALLY_ALLOCATED
          : CaseAllocationStatus.WAITING;
      } else if (completeCount < lines.length) {
        next = CaseAllocationStatus.PARTIALLY_ALLOCATED;
      } else {
        next = CaseAllocationStatus.FULLY_ALLOCATED;
      }
    }

    await tx.transportRequest.update({
      where: { id: transportRequestId },
      data: {
        allocationStatus: next,
        readyForQueue: false,
        allocationConfirmedAt: null,
        allocationConfirmedById: null,
      },
    });
  }

  private async loadCase(transportRequestId: string, actor: AuthUser) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
      include: {
        company: { select: { id: true, name: true } },
        cargoCategory: {
          select: { id: true, code: true, nameEn: true, nameAr: true },
        },
      },
    });
    if (!request) throw new NotFoundException('Transport request not found');
    if (!request.companyId || !request.company) {
      throw new BadRequestException(
        'Allocation is only available for company transport requests',
      );
    }
    this.validation.assertActorAccess(actor, request.companyId);
    return { ...request, companyId: request.companyId, company: request.company };
  }

  private companyIdForAllocation(request: { companyId: string | null }) {
    if (!request.companyId) {
      throw new BadRequestException(
        'Allocation is only available for company transport requests',
      );
    }
    return request.companyId;
  }
}

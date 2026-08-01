import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  Prisma,
  Role,
  SlotStatus,
  VehicleHistoryEventType,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { defaultsForVehicleType } from '../fleet/vehicle-capability-defaults';
import {
  CreateVehicleDto,
  TrailerDto,
  UpdateVehicleDto,
  VehicleFilterQueryDto,
} from './dto/vehicle.dto';
import { paginate, paginatedResult } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import { ResourceAccessService } from '../access/resource-access.service';

const ACTIVE_ASSIGNMENT: SlotStatus[] = [
  SlotStatus.PENDING_ASSIGNMENT,
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.DOCUMENT_ISSUED,
];

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly compatibility: FleetCompatibilityService,
    private readonly vehicleHistory: VehicleHistoryService,
    private readonly access: ResourceAccessService,
  ) {}

  private resolveCapabilities(dto: CreateVehicleDto | UpdateVehicleDto, vehicleType: VehicleType) {
    const defaults = defaultsForVehicleType(vehicleType);
    return {
      supportsTrailer: dto.supportsTrailer ?? defaults.supportsTrailer,
      supportsSemiTrailer: dto.supportsSemiTrailer ?? defaults.supportsSemiTrailer,
      hazardousCargoAllowed:
        dto.hazardousCargoAllowed ?? defaults.hazardousCargoAllowed,
      liquidCargoAllowed: dto.liquidCargoAllowed ?? defaults.liquidCargoAllowed,
      refrigeratedCargoAllowed:
        dto.refrigeratedCargoAllowed ?? defaults.refrigeratedCargoAllowed,
      oversizedCargoAllowed:
        dto.oversizedCargoAllowed ?? defaults.oversizedCargoAllowed,
      maxGrossWeightTons: dto.maxGrossWeightTons,
      maxCargoWeightTons: dto.maxCargoWeightTons ?? dto.capacityTons,
      businessNotes: dto.businessNotes,
    };
  }

  async create(dto: CreateVehicleDto, actor: AuthUser) {
    const caps = this.resolveCapabilities(dto, dto.vehicleType);
    this.compatibility.assertVehicleCapabilitiesConsistent({
      vehicleType: dto.vehicleType,
      manufactureYear: dto.manufactureYear,
      ...caps,
      capacityTons: dto.capacityTons,
    });
    this.compatibility.assertVehicleTrailerComposition(
      dto.vehicleType,
      caps.supportsTrailer,
      caps.supportsSemiTrailer,
      dto.trailer,
    );

    const { companyId, ownerUserId } = this.resolveOwnershipForCreate(
      dto,
      actor,
    );

    const plateNumber = this.normalizePlate(dto.plateNumber);
    const existing = await this.prisma.vehicle.findFirst({
      where: { plateNumber, deletedAt: null },
    });
    if (existing) throw new ConflictException('Plate number already exists');

    if (dto.trailer) {
      await this.ensureTrailerNumberAvailable(dto.trailer.trailerNumber);
    }

    const vehicle = await this.prisma.vehicle.create({
      data: {
        plateNumber,
        vehicleType: dto.vehicleType,
        capacityTons: dto.capacityTons,
        manufactureYear: dto.manufactureYear,
        status: dto.status ?? VehicleStatus.ACTIVE,
        ...caps,
        companyId,
        ownerUserId,
        trailer: dto.trailer
          ? { create: this.toTrailerCreateData(dto.trailer) }
          : undefined,
      },
      include: {
        trailer: true,
        company: { select: { id: true, name: true } },
        ownerUser: { select: { id: true, fullName: true } },
      },
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'Vehicle',
      entityId: vehicle.id,
      userId: actor.id,
      metadata: dto.trailer
        ? {
            trailerAction: 'attach',
            trailerNumber: this.normalizePlate(dto.trailer.trailerNumber),
            trailerType: dto.trailer.trailerType,
          }
        : undefined,
    });

    await this.vehicleHistory.recordEvent({
      vehicleId: vehicle.id,
      eventType: VehicleHistoryEventType.CREATED,
      eventTitle: 'Vehicle created',
      eventDescription: `Registered plate ${vehicle.plateNumber}`,
      actorUserId: actor.id,
      companyId: vehicle.companyId,
      referenceType: 'Vehicle',
      referenceId: vehicle.id,
    });

    return vehicle;
  }

  async findAll(query: VehicleFilterQueryDto, actor: AuthUser) {
    const { skip, take, page, limit } = paginate(query.page, query.limit);
    const assignedFilter =
      query.availability === 'AVAILABLE'
        ? {
            NOT: {
              slots: {
                some: { status: { in: ACTIVE_ASSIGNMENT } },
              },
            },
          }
        : query.availability === 'ASSIGNED'
          ? {
              slots: {
                some: { status: { in: ACTIVE_ASSIGNMENT } },
              },
            }
          : {};

    const where: Prisma.VehicleWhereInput = {
      ...this.access.vehicleListWhere(actor, query),
      ...(query.vehicleType ? { vehicleType: query.vehicleType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.hazardousCargoAllowed !== undefined
        ? { hazardousCargoAllowed: query.hazardousCargoAllowed }
        : {}),
      ...(query.liquidCargoAllowed !== undefined
        ? { liquidCargoAllowed: query.liquidCargoAllowed }
        : {}),
      ...(query.refrigeratedCargoAllowed !== undefined
        ? { refrigeratedCargoAllowed: query.refrigeratedCargoAllowed }
        : {}),
      ...(query.oversizedCargoAllowed !== undefined
        ? { oversizedCargoAllowed: query.oversizedCargoAllowed }
        : {}),
      ...(query.supportsTrailer !== undefined
        ? { supportsTrailer: query.supportsTrailer }
        : {}),
      ...(query.capacityMin !== undefined || query.capacityMax !== undefined
        ? {
            capacityTons: {
              ...(query.capacityMin !== undefined
                ? { gte: query.capacityMin }
                : {}),
              ...(query.capacityMax !== undefined
                ? { lte: query.capacityMax }
                : {}),
            },
          }
        : {}),
      ...(query.yearMin !== undefined || query.yearMax !== undefined
        ? {
            manufactureYear: {
              ...(query.yearMin !== undefined ? { gte: query.yearMin } : {}),
              ...(query.yearMax !== undefined ? { lte: query.yearMax } : {}),
            },
          }
        : {}),
      ...(query.trailerType || query.trailerBodyType
        ? {
            trailer: {
              is: {
                deletedAt: null,
                ...(query.trailerType
                  ? { trailerType: query.trailerType }
                  : {}),
                ...(query.trailerBodyType
                  ? { bodyType: query.trailerBodyType }
                  : {}),
              },
            },
          }
        : {}),
      ...assignedFilter,
      ...(query.search
        ? {
            OR: [
              { plateNumber: { contains: query.search, mode: 'insensitive' } },
              {
                trailer: {
                  trailerNumber: {
                    contains: query.search,
                    mode: 'insensitive',
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.vehicle.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        include: {
          trailer: true,
          company: { select: { id: true, name: true } },
          ownerUser: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return paginatedResult(items, total, page, limit);
  }

  async findOne(id: string, actor?: AuthUser) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, deletedAt: null },
      include: {
        trailer: true,
        company: true,
        ownerUser: { select: { id: true, fullName: true, email: true } },
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    if (actor) await this.assertVehicleAccess(vehicle, actor);
    return vehicle;
  }

  async update(id: string, dto: UpdateVehicleDto, actor: AuthUser) {
    const existing = await this.findOne(id, actor);
    this.assertOwnershipMutation(dto, actor);

    const resultingVehicleType = dto.vehicleType ?? existing.vehicleType;
    const caps = this.resolveCapabilities(
      {
        ...dto,
        supportsTrailer: dto.supportsTrailer ?? existing.supportsTrailer,
        supportsSemiTrailer:
          dto.supportsSemiTrailer ?? existing.supportsSemiTrailer,
        hazardousCargoAllowed:
          dto.hazardousCargoAllowed ?? existing.hazardousCargoAllowed,
        liquidCargoAllowed:
          dto.liquidCargoAllowed ?? existing.liquidCargoAllowed,
        refrigeratedCargoAllowed:
          dto.refrigeratedCargoAllowed ?? existing.refrigeratedCargoAllowed,
        oversizedCargoAllowed:
          dto.oversizedCargoAllowed ?? existing.oversizedCargoAllowed,
        capacityTons:
          dto.capacityTons !== undefined
            ? dto.capacityTons
            : existing.capacityTons
              ? Number(existing.capacityTons)
              : undefined,
        maxCargoWeightTons:
          dto.maxCargoWeightTons !== undefined
            ? dto.maxCargoWeightTons
            : existing.maxCargoWeightTons
              ? Number(existing.maxCargoWeightTons)
              : undefined,
      },
      resultingVehicleType,
    );

    let hasTrailerInput = Object.prototype.hasOwnProperty.call(dto, 'trailer');
    let resultingTrailer = hasTrailerInput
      ? dto.trailer
      : existing.trailer
        ? {
            trailerType: existing.trailer.trailerType,
            bodyType: existing.trailer.bodyType,
            manufactureYear: existing.trailer.manufactureYear,
            capacityTons: existing.trailer.capacityTons
              ? Number(existing.trailer.capacityTons)
              : null,
          }
        : null;
    let trailerForUpdate = hasTrailerInput ? dto.trailer : undefined;

    // Auto-detach when vehicle no longer supports trailers.
    if (!hasTrailerInput && existing.trailer && !caps.supportsTrailer) {
      hasTrailerInput = true;
      resultingTrailer = null;
      trailerForUpdate = null;
    }

    this.compatibility.assertVehicleCapabilitiesConsistent({
      vehicleType: resultingVehicleType,
      manufactureYear: dto.manufactureYear ?? existing.manufactureYear,
      ...caps,
      capacityTons:
        dto.capacityTons !== undefined
          ? dto.capacityTons
          : existing.capacityTons
            ? Number(existing.capacityTons)
            : undefined,
    });
    this.compatibility.assertVehicleTrailerComposition(
      resultingVehicleType,
      caps.supportsTrailer,
      caps.supportsSemiTrailer,
      resultingTrailer,
    );

    const companyId =
      dto.companyId !== undefined ? dto.companyId : existing.companyId;
    const ownerUserId =
      dto.ownerUserId !== undefined ? dto.ownerUserId : existing.ownerUserId;
    if (companyId && ownerUserId) {
      throw new BadRequestException(
        'Vehicle cannot belong to both a company and an owner-operator',
      );
    }
    if (!companyId && !ownerUserId) {
      throw new BadRequestException(
        'Vehicle must belong to a company or an owner-operator',
      );
    }

    if (dto.plateNumber) {
      const clash = await this.prisma.vehicle.findFirst({
        where: {
          plateNumber: this.normalizePlate(dto.plateNumber),
          deletedAt: null,
          NOT: { id },
        },
      });
      if (clash) {
        throw new ConflictException('Plate number already exists');
      }
    }

    let trailerAction: 'attach' | 'update' | 'detach' | undefined;
    if (hasTrailerInput) {
      if (!trailerForUpdate) trailerAction = 'detach';
      else if (!existing.trailer) trailerAction = 'attach';
      else trailerAction = 'update';
    }

    const vehicle = await this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id },
        data: {
          plateNumber: dto.plateNumber
            ? this.normalizePlate(dto.plateNumber)
            : undefined,
          vehicleType: dto.vehicleType,
          capacityTons: dto.capacityTons,
          manufactureYear: dto.manufactureYear,
          status: dto.status,
          ...caps,
          companyId: dto.companyId,
          ownerUserId: dto.ownerUserId,
        },
      });

      if (hasTrailerInput) {
        await this.updateTrailer(tx, id, existing.trailer, trailerForUpdate);
      }

      return tx.vehicle.findUniqueOrThrow({
        where: { id },
        include: {
          trailer: true,
          company: { select: { id: true, name: true } },
          ownerUser: { select: { id: true, fullName: true } },
        },
      });
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Vehicle',
      entityId: id,
      userId: actor.id,
      metadata: trailerAction
        ? {
            trailerAction,
            trailerId: vehicle.trailer?.id ?? existing.trailer?.id,
            trailerType:
              vehicle.trailer?.trailerType ?? existing.trailer?.trailerType,
          }
        : undefined,
    });

    if (dto.status && dto.status !== existing.status) {
      await this.vehicleHistory.recordEvent({
        vehicleId: id,
        eventType: VehicleHistoryEventType.STATUS_CHANGED,
        eventTitle: 'Vehicle status changed',
        eventDescription: `${existing.status} → ${dto.status}`,
        actorUserId: actor.id,
        companyId: vehicle.companyId,
        plateNumberSnapshot: vehicle.plateNumber,
        referenceType: 'Vehicle',
        referenceId: id,
        metadata: { from: existing.status, to: dto.status },
      });
    } else {
      await this.vehicleHistory.recordEvent({
        vehicleId: id,
        eventType: VehicleHistoryEventType.UPDATED,
        eventTitle: 'Vehicle updated',
        actorUserId: actor.id,
        companyId: vehicle.companyId,
        plateNumberSnapshot: vehicle.plateNumber,
        referenceType: 'Vehicle',
        referenceId: id,
        metadata: trailerAction ? { trailerAction } : undefined,
      });
    }

    return vehicle;
  }

  async remove(id: string, actor: AuthUser) {
    const vehicle = await this.findOne(id, actor);
    const deletedAt = new Date();
    const tombstone = deletedAt.getTime();

    await this.prisma.$transaction(async (tx) => {
      if (vehicle.trailer) {
        await tx.trailer.update({
          where: { id: vehicle.trailer.id },
          data: {
            vehicleId: null,
            deletedAt,
            status: VehicleStatus.INACTIVE,
            // Free unique trailerNumber for future re-registration.
            trailerNumber: `${vehicle.trailer.trailerNumber}__DEL__${tombstone}`,
          },
        });
      }

      await tx.vehicle.update({
        where: { id },
        data: {
          deletedAt,
          status: VehicleStatus.INACTIVE,
          // Free unique plateNumber for future re-registration.
          plateNumber: `${vehicle.plateNumber}__DEL__${tombstone}`,
        },
      });
    });
    await this.audit.log({
      action: AuditAction.DELETE,
      entityType: 'Vehicle',
      entityId: id,
      userId: actor.id,
      metadata: vehicle.trailer
        ? { trailerAction: 'detach', trailerId: vehicle.trailer.id }
        : undefined,
    });
    await this.vehicleHistory.recordEvent({
      vehicleId: id,
      eventType: VehicleHistoryEventType.SOFT_DELETED,
      eventTitle: 'Vehicle soft-deleted',
      eventDescription: `Plate ${vehicle.plateNumber} deactivated`,
      actorUserId: actor.id,
      companyId: vehicle.companyId,
      plateNumberSnapshot: vehicle.plateNumber,
      referenceType: 'Vehicle',
      referenceId: id,
    });
    return { deleted: true };
  }

  private async assertVehicleAccess(
    vehicle: {
      id?: string;
      companyId: string | null;
      ownerUserId: string | null;
    },
    actor: AuthUser,
  ) {
    if (
      actor.role === Role.ADMIN ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.CONTROLLER
    ) {
      return;
    }
    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      vehicle.companyId === actor.companyId
    ) {
      return;
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER && vehicle.ownerUserId === actor.id) {
      return;
    }
    if (actor.role === Role.DRIVER && vehicle.id) {
      const assigned = await this.prisma.requestVehicleSlot.findFirst({
        where: {
          vehicleId: vehicle.id,
          driverUserId: actor.id,
          status: {
            in: [
              SlotStatus.PRELIMINARY,
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.READY_FOR_LOADING,
              SlotStatus.DOCUMENT_ISSUED,
            ],
          },
        },
        select: { id: true },
      });
      if (assigned) return;
    }
    throw new ForbiddenException('Access denied');
  }

  async getHistory(
    id: string,
    actor: AuthUser,
    query: {
      eventType?: VehicleHistoryEventType;
      page?: number;
      limit?: number;
      from?: string;
      to?: string;
    },
  ) {
    await this.findOne(id, actor);
    return this.vehicleHistory.listForVehicle(id, {
      eventType: query.eventType,
      page: query.page,
      limit: query.limit,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
  }

  async getHistoryByPlate(
    plateNumber: string,
    actor: AuthUser,
    query: {
      eventType?: VehicleHistoryEventType;
      page?: number;
      limit?: number;
      from?: string;
      to?: string;
    },
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: {
        plateNumber: this.normalizePlate(plateNumber),
        deletedAt: null,
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    await this.assertVehicleAccess(vehicle, actor);
    return this.getHistory(vehicle.id, actor, query);
  }

  async getPermits(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    const docs = await this.prisma.transportDocument.findMany({
      where: { vehicleId: id },
      select: { permitId: true },
      distinct: ['permitId'],
    });
    const permitIds = docs.map((d) => d.permitId);
    const slotCaseIds = await this.prisma.requestVehicleSlot.findMany({
      where: { vehicleId: id },
      select: { transportRequestId: true },
      distinct: ['transportRequestId'],
    });
    const permits = await this.prisma.permit.findMany({
      where: {
        OR: [
          ...(permitIds.length ? [{ id: { in: permitIds } }] : []),
          {
            transportRequestId: {
              in: slotCaseIds.map((s) => s.transportRequestId),
            },
          },
        ],
      },
      include: {
        transportRequest: {
          select: {
            id: true,
            caseNumber: true,
            requestNumber: true,
            cargoName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return { items: permits };
  }

  async getTransportDocuments(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    const items = await this.prisma.transportDocument.findMany({
      where: { vehicleId: id },
      orderBy: { createdAt: 'desc' },
      include: {
        permit: { select: { id: true, permitNumber: true, status: true } },
        transportRequest: {
          select: { id: true, caseNumber: true, requestNumber: true },
        },
      },
    });
    return { items };
  }

  async getQueueHistory(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    const [entries, offers, cancellations] = await Promise.all([
      this.prisma.queueEntry.findMany({
        where: { vehicleId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          transportRequest: {
            select: {
              id: true,
              caseNumber: true,
              requestNumber: true,
              cargoName: true,
            },
          },
          driverUser: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.queueOffer.findMany({
        where: { vehicleId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          transportRequest: {
            select: { id: true, caseNumber: true, requestNumber: true },
          },
        },
      }),
      this.prisma.vehicleQueueCancellation.findMany({
        where: { vehicleId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return { entries, offers, cancellations };
  }

  async getAllocations(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    const [allocations, history] = await Promise.all([
      this.prisma.vehicleAllocation.findMany({
        where: { vehicleId: id },
        orderBy: { createdAt: 'desc' },
        include: {
          transportRequest: {
            select: {
              id: true,
              caseNumber: true,
              requestNumber: true,
              status: true,
            },
          },
          driverUser: { select: { id: true, fullName: true } },
          trailer: { select: { id: true, trailerNumber: true } },
        },
      }),
      this.prisma.vehicleAllocationHistory.findMany({
        where: {
          OR: [{ previousVehicleId: id }, { newVehicleId: id }],
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          actorUser: { select: { id: true, fullName: true } },
          transportRequest: {
            select: { id: true, caseNumber: true, requestNumber: true },
          },
        },
      }),
    ]);
    return { allocations, history };
  }

  async getOperationalSummary(id: string, actor: AuthUser) {
    const vehicle = await this.findOne(id, actor);
    const [
      standing,
      activeSlot,
      pendingOffer,
      activeDoc,
      permitCount,
      docCount,
      historyCount,
      recentEvents,
    ] = await Promise.all([
      vehicle.queuePositionAt
        ? Promise.resolve(true)
        : Promise.resolve(false),
      this.prisma.requestVehicleSlot.findFirst({
        where: {
          vehicleId: id,
          status: {
            in: [
              SlotStatus.PRELIMINARY,
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.READY_FOR_LOADING,
              SlotStatus.DOCUMENT_ISSUED,
            ],
          },
        },
        include: {
          transportRequest: {
            select: { id: true, caseNumber: true, requestNumber: true },
          },
        },
      }),
      this.prisma.queueOffer.findFirst({
        where: { vehicleId: id, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.transportDocument.findFirst({
        where: {
          vehicleId: id,
          status: {
            in: ['PREPARED', 'GENERATED', 'PRINTED', 'ISSUED', 'IN_USE'],
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.permit.count({
        where: {
          OR: [
            { transportDocuments: { some: { vehicleId: id } } },
            {
              transportRequest: {
                slots: { some: { vehicleId: id } },
              },
            },
          ],
        },
      }),
      this.prisma.transportDocument.count({ where: { vehicleId: id } }),
      this.prisma.vehicleHistoryLog.count({ where: { vehicleId: id } }),
      this.prisma.vehicleHistoryLog.findMany({
        where: { vehicleId: id },
        orderBy: { occurredAt: 'desc' },
        take: 5,
      }),
    ]);

    return {
      vehicle: {
        id: vehicle.id,
        plateNumber: vehicle.plateNumber,
        status: vehicle.status,
        vehicleType: vehicle.vehicleType,
        companyId: vehicle.companyId,
        ownerUserId: vehicle.ownerUserId,
      },
      flags: {
        inStandingQueue: Boolean(standing),
        hasActiveSlot: Boolean(activeSlot),
        hasPendingOffer: Boolean(pendingOffer),
        hasActiveDocument: Boolean(activeDoc),
      },
      current: {
        slot: activeSlot,
        offer: pendingOffer,
        document: activeDoc,
        queuePositionAt: vehicle.queuePositionAt,
      },
      counts: {
        permits: permitCount,
        documents: docCount,
        historyEvents: historyCount,
      },
      recentEvents,
    };
  }

  private resolveOwnershipForCreate(
    dto: CreateVehicleDto,
    actor: AuthUser,
  ): { companyId?: string; ownerUserId?: string } {
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) {
        throw new BadRequestException('Transport company has no companyId');
      }
      if (dto.ownerUserId) {
        throw new ForbiddenException(
          'Transport company cannot assign owner-operator ownership',
        );
      }
      if (dto.companyId && dto.companyId !== actor.companyId) {
        throw new ForbiddenException(
          'Cannot assign vehicle to another company',
        );
      }
      return { companyId: actor.companyId };
    }

    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      if (dto.companyId) {
        throw new ForbiddenException(
          'Individual carrier cannot assign company ownership',
        );
      }
      if (dto.ownerUserId && dto.ownerUserId !== actor.id) {
        throw new ForbiddenException(
          'Individual carrier can only own their own vehicles',
        );
      }
      return { ownerUserId: actor.id };
    }

    // ADMIN / SUPERVISOR may set either side explicitly.
    if (dto.companyId && dto.ownerUserId) {
      throw new BadRequestException(
        'Vehicle cannot belong to both a company and an owner-operator',
      );
    }
    if (!dto.companyId && !dto.ownerUserId) {
      throw new BadRequestException('companyId or ownerUserId is required');
    }
    return { companyId: dto.companyId, ownerUserId: dto.ownerUserId };
  }

  private assertOwnershipMutation(dto: UpdateVehicleDto, actor: AuthUser) {
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (dto.ownerUserId) {
        throw new ForbiddenException(
          'Transport company cannot assign owner-operator ownership',
        );
      }
      if (dto.companyId !== undefined && dto.companyId !== actor.companyId) {
        throw new ForbiddenException(
          'Cannot reassign vehicle to another company',
        );
      }
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      if (dto.companyId) {
        throw new ForbiddenException(
          'Individual carrier cannot assign company ownership',
        );
      }
      if (dto.ownerUserId !== undefined && dto.ownerUserId !== actor.id) {
        throw new ForbiddenException(
          'Individual carrier can only own their own vehicles',
        );
      }
    }
  }

  private normalizePlate(value: string) {
    return value.trim().toUpperCase();
  }

  private toTrailerCreateData(
    dto: TrailerDto,
  ): Prisma.TrailerCreateWithoutVehicleInput {
    return {
      trailerNumber: this.normalizePlate(dto.trailerNumber),
      trailerType: dto.trailerType,
      bodyType: dto.bodyType,
      capacityTons: dto.capacityTons,
      manufactureYear: dto.manufactureYear,
      status: dto.status ?? VehicleStatus.ACTIVE,
    };
  }

  private async ensureTrailerNumberAvailable(trailerNumber: string) {
    const existing = await this.prisma.trailer.findFirst({
      where: {
        trailerNumber: this.normalizePlate(trailerNumber),
        deletedAt: null,
      },
    });
    if (existing) {
      throw new ConflictException('Trailer number already exists');
    }
  }

  private async updateTrailer(
    tx: Prisma.TransactionClient,
    vehicleId: string,
    existing: {
      id: string;
      trailerNumber: string;
    } | null,
    trailer?: TrailerDto | null,
  ) {
    const tombstone = Date.now();

    if (!trailer) {
      if (existing) {
        await tx.trailer.update({
          where: { id: existing.id },
          data: {
            vehicleId: null,
            deletedAt: new Date(),
            status: VehicleStatus.INACTIVE,
            trailerNumber: `${existing.trailerNumber}__DEL__${tombstone}`,
          },
        });
      }
      return;
    }

    const trailerNumber = this.normalizePlate(trailer.trailerNumber);
    const numberConflict = await tx.trailer.findFirst({
      where: {
        trailerNumber,
        deletedAt: null,
        ...(existing ? { NOT: { id: existing.id } } : {}),
      },
    });
    if (numberConflict) {
      throw new ConflictException('Trailer number already exists');
    }

    if (!existing) {
      await tx.trailer.create({
        data: {
          ...this.toTrailerCreateData(trailer),
          vehicle: { connect: { id: vehicleId } },
        },
      });
      return;
    }

    if (existing.trailerNumber === trailerNumber) {
      await tx.trailer.update({
        where: { id: existing.id },
        data: this.toTrailerCreateData(trailer),
      });
      return;
    }

    await tx.trailer.update({
      where: { id: existing.id },
      data: {
        vehicleId: null,
        deletedAt: new Date(),
        status: VehicleStatus.INACTIVE,
        trailerNumber: `${existing.trailerNumber}__DEL__${tombstone}`,
      },
    });
    await tx.trailer.create({
      data: {
        ...this.toTrailerCreateData(trailer),
        vehicle: { connect: { id: vehicleId } },
      },
    });
  }
}

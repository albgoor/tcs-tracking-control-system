import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AllocationSource,
  AuditAction,
  CaseAllocationStatus,
  CaseApprovalActionType,
  CaseAttachmentStatus,
  CaseAttachmentType,
  CasePriority,
  CaseTimelineEventType,
  DeliveryMethod,
  PermitStatus,
  Prisma,
  Role,
  SlotStatus,
  TransportRequestStatus,
  UserStatus,
  AllocationLineStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { TransportCaseValidationService } from './transport-case-validation.service';
import { TransportCaseCapacityService } from './transport-case-capacity.service';
import { TransportCaseTimelineService } from './transport-case-timeline.service';
import { TransportCaseApprovalService } from './transport-case-approval.service';
import {
  CreateCaseAttachmentDto,
  CreateTransportRequestDto,
  RejectRequestDto,
  ReturnToDraftDto,
  TransportCaseFilterQueryDto,
  UpdateCaseAttachmentDto,
  UpdateTransportRequestDto,
} from './dto/transport-request.dto';
import { paginate, paginatedResult } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';

const cargoCategorySelect = {
  id: true,
  code: true,
  nameEn: true,
  nameAr: true,
  description: true,
} as const;

const createdBySelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
} as const;

@Injectable()
export class TransportRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly compatibility: FleetCompatibilityService,
    private readonly validation: TransportCaseValidationService,
    private readonly capacity: TransportCaseCapacityService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly approvals: TransportCaseApprovalService,
    private readonly access: ResourceAccessService,
  ) {}

  async create(dto: CreateTransportRequestDto, actor: AuthUser) {
    let companyId: string | null = dto.companyId ?? null;
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) {
        throw new BadRequestException('User is not linked to a company');
      }
      companyId = actor.companyId;
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      companyId = null;
    }
    if (actor.role === Role.TRANSPORT_COMPANY && !companyId) {
      throw new BadRequestException('companyId is required');
    }

    if (companyId) await this.validation.assertCompanyActive(companyId);
    this.validation.assertDates(
      dto.requestedDeliveryDate,
      dto.estimatedArrivalDate,
    );

    const hazardType = dto.hazardType ?? dto.hazardClassification;

    await this.validation.assertFleetCompatible({
      cargoCategoryId: dto.cargoCategoryId,
      vehicleType: dto.vehicleType,
      weightTons: dto.weightTons,
    });

    if (companyId) {
      await this.validation.assertNoDuplicate({
        companyId,
        cargoCategoryId: dto.cargoCategoryId,
        pickupLocation: dto.pickupLocation,
        destination: dto.destination,
        requestedDeliveryDate: dto.requestedDeliveryDate,
      });
    }

    const countResolved = this.validation.resolveVehicleCount({
      weightTons: dto.weightTons,
      vehicleType: dto.vehicleType,
      numberOfTrucks: dto.numberOfTrucks,
      vehicleCountOverridden: dto.vehicleCountOverridden,
      actorRole: actor.role as Role,
    });

    let recommendedVehicleType = dto.vehicleType;
    try {
      const rec = await this.compatibility.getRecommendations(
        dto.cargoCategoryId,
      );
      if (rec.allowedVehicleTypes.length) {
        recommendedVehicleType = rec.allowedVehicleTypes.includes(
          dto.vehicleType,
        )
          ? dto.vehicleType
          : (rec.allowedVehicleTypes[0] as typeof dto.vehicleType);
      }
    } catch {
      // recommendations optional at create if rules missing
    }

    const requestNumber = await this.nextRequestNumber();
    const caseNumber = await this.nextCaseNumber();

    const request = await this.prisma.transportRequest.create({
      data: {
        requestNumber,
        caseNumber,
        companyId,
        createdById: actor.id,
        cargoName: dto.cargoName,
        cargoCategoryId: dto.cargoCategoryId,
        weightTons: dto.weightTons,
        hazardType,
        hazardClassification: dto.hazardClassification ?? dto.hazardType,
        cargoDescription: dto.cargoDescription,
        packagingType: dto.packagingType,
        temperatureRequirement: dto.temperatureRequirement,
        specialHandlingInstructions: dto.specialHandlingInstructions,
        pickupLocation: dto.pickupLocation,
        destination: dto.destination,
        loadingLocation: dto.loadingLocation,
        unloadingLocation: dto.unloadingLocation,
        locationNotes: dto.locationNotes,
        requestedDeliveryDate: dto.requestedDeliveryDate
          ? new Date(dto.requestedDeliveryDate)
          : undefined,
        estimatedArrivalDate: dto.estimatedArrivalDate
          ? new Date(dto.estimatedArrivalDate)
          : undefined,
        clearanceCompanyName: dto.clearanceCompanyName,
        clearanceCompanyNumber: dto.clearanceCompanyNumber,
        numberOfTrucks: countResolved.numberOfTrucks,
        recommendedVehicleCount: countResolved.recommended,
        vehicleCountOverridden: countResolved.overridden,
        recommendedVehicleType,
        vehicleType: dto.vehicleType,
        deliveryMethod: dto.deliveryMethod ?? DeliveryMethod.SINGLE_BATCH,
        priority: dto.priority ?? CasePriority.NORMAL,
        customsDeclarationFileId: dto.customsDeclarationFileId,
        status: TransportRequestStatus.DRAFT,
      },
      include: {
        cargoCategory: { select: cargoCategorySelect },
        company: true,
        createdBy: { select: createdBySelect },
      },
    });

    await this.timeline.record({
      transportRequestId: request.id,
      eventType: CaseTimelineEventType.CREATED,
      title: 'Case Created',
      body: `Transport case ${caseNumber} created`,
      actorUserId: actor.id,
      metadata: { caseNumber, requestNumber },
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'TransportRequest',
      entityId: request.id,
      userId: actor.id,
      metadata: { caseNumber, requestNumber },
    });

    return request;
  }

  async findAll(query: TransportCaseFilterQueryDto, actor: AuthUser) {
    const { skip, take, page, limit } = paginate(query.page, query.limit);
    const where: Prisma.TransportRequestWhereInput = {
      AND: [
        this.access.caseListWhere(actor, query),
        {
      ...(query.status ? { status: query.status } : {}),
      ...(query.cargoCategoryId
        ? { cargoCategoryId: query.cargoCategoryId }
        : {}),
      ...(query.vehicleType ? { vehicleType: query.vehicleType } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.caseNumber
        ? {
            caseNumber: {
              contains: query.caseNumber,
              mode: 'insensitive',
            },
          }
        : {}),
      ...(query.origin
        ? {
            OR: [
              {
                pickupLocation: {
                  contains: query.origin,
                  mode: 'insensitive',
                },
              },
              {
                loadingLocation: {
                  contains: query.origin,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      ...(query.destination
        ? {
            OR: [
              {
                destination: {
                  contains: query.destination,
                  mode: 'insensitive',
                },
              },
              {
                unloadingLocation: {
                  contains: query.destination,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      ...(query.createdFrom || query.createdTo
        ? {
            createdAt: {
              ...(query.createdFrom
                ? { gte: new Date(query.createdFrom) }
                : {}),
              ...(query.createdTo ? { lte: new Date(query.createdTo) } : {}),
            },
          }
        : {}),
      ...(query.deliveryFrom || query.deliveryTo
        ? {
            requestedDeliveryDate: {
              ...(query.deliveryFrom
                ? { gte: new Date(query.deliveryFrom) }
                : {}),
              ...(query.deliveryTo ? { lte: new Date(query.deliveryTo) } : {}),
            },
          }
        : {}),
      ...(query.weightMin !== undefined || query.weightMax !== undefined
        ? {
            weightTons: {
              ...(query.weightMin !== undefined
                ? { gte: query.weightMin }
                : {}),
              ...(query.weightMax !== undefined
                ? { lte: query.weightMax }
                : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                requestNumber: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              {
                caseNumber: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              { cargoName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
        },
      ],
    };

    const sortField = query.sortBy || 'createdAt';
    const allowedSort = new Set([
      'createdAt',
      'updatedAt',
      'caseNumber',
      'requestNumber',
      'status',
      'priority',
      'weightTons',
      'requestedDeliveryDate',
    ]);
    const orderByKey = allowedSort.has(sortField) ? sortField : 'createdAt';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.transportRequest.findMany({
        where,
        skip,
        take,
        orderBy: {
          [orderByKey]: query.sortOrder === 'asc' ? 'asc' : 'desc',
        },
        include: {
          company: { select: { id: true, name: true } },
          cargoCategory: { select: cargoCategorySelect },
          permit: true,
          createdBy: { select: createdBySelect },
        },
      }),
      this.prisma.transportRequest.count({ where }),
    ]);

    return paginatedResult(items, total, page, limit);
  }

  async findOne(id: string, actor?: AuthUser) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id, deletedAt: null },
      include: {
        company: true,
        createdBy: { select: createdBySelect },
        cargoCategory: { select: cargoCategorySelect },
        permit: true,
        slots: {
          include: {
            vehicle: { include: { trailer: true } },
            driverUser: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
            transportDocument: true,
          },
          orderBy: { slotIndex: 'asc' },
        },
        queueEntries: {
          orderBy: { queueNumber: 'asc' },
          include: {
            driverUser: { select: { id: true, fullName: true } },
          },
        },
        customsDeclarationFile: true,
        attachments: {
          where: { status: CaseAttachmentStatus.ACTIVE },
          include: {
            file: true,
            uploadedBy: { select: { id: true, fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        timelineEvents: {
          orderBy: { createdAt: 'asc' },
          include: {
            actorUser: { select: { id: true, fullName: true, role: true } },
          },
        },
        approvalActions: {
          orderBy: { createdAt: 'asc' },
          include: {
            actorUser: {
              select: { id: true, fullName: true, role: true, email: true },
            },
          },
        },
        trackingEvents: { orderBy: { createdAt: 'asc' }, take: 20 },
        transportDocuments: true,
      },
    });
    if (!request) throw new NotFoundException('Transport case not found');
    if (actor) await this.access.assertCanViewCase(id, actor);

    if (
      actor?.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      request.companyId !== actor.companyId
    ) {
      throw new ForbiddenException('Access denied');
    }

    if (actor?.role === Role.DRIVER) {
      const assigned = request.slots.some(
        (s) =>
          s.driverUserId === actor.id &&
          s.allocationSource === AllocationSource.COMPANY,
      );
      if (!assigned || !actor.companyId || request.companyId !== actor.companyId) {
        throw new ForbiddenException('Access denied');
      }
    }

    if (actor?.role === Role.INDIVIDUAL_CARRIER) {
      const involved = request.slots.some(
        (s) =>
          s.driverUserId === actor.id &&
          s.allocationSource === AllocationSource.INDIVIDUAL,
      );
      const inQueue = request.queueEntries.some(
        (e) => e.driverUserId === actor.id,
      );
      if (request.createdById !== actor.id && !involved && !inQueue) {
        throw new ForbiddenException('Access denied');
      }
    }

    let recommendations = null;
    try {
      recommendations = await this.compatibility.getRecommendations(
        request.cargoCategoryId,
      );
    } catch {
      recommendations = null;
    }

    const capacityHint = this.capacity.recommendVehicleCount(
      Number(request.weightTons),
      request.vehicleType,
    );

    const waitingQueue = request.queueEntries.filter(
      (e) => e.status === 'WAITING' || e.status === 'CALLED',
    );

    const auditLogs =
      actor &&
      (actor.role === Role.ADMIN || actor.role === Role.SUPERVISOR)
        ? await this.prisma.auditLog.findMany({
            where: { entityType: 'TransportRequest', entityId: id },
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: {
              user: { select: { id: true, fullName: true, role: true } },
            },
          })
        : [];

    const allocatedSlots = request.slots.filter((s) => s.vehicleId);
    const allocationSummary = allocatedSlots.length
      ? allocatedSlots.map((s) => ({
          slotId: s.id,
          slotIndex: s.slotIndex,
          status: s.status,
          allocationSource: s.allocationSource,
          vehicle: s.vehicle
            ? {
                id: s.vehicle.id,
                plateNumber: s.vehicle.plateNumber,
                vehicleType: s.vehicle.vehicleType,
                trailer: s.vehicle.trailer
                  ? {
                      trailerNumber: s.vehicle.trailer.trailerNumber,
                      bodyType: s.vehicle.trailer.bodyType,
                    }
                  : null,
              }
            : null,
          driver: s.driverUser,
        }))
      : null;

    return {
      ...request,
      recommendations,
      capacityHint,
      placeholders: {
        allocation: {
          status: request.allocationStatus,
          readyForQueue: request.readyForQueue,
          allocationConfirmedAt: request.allocationConfirmedAt,
          plan:
            allocationSummary ??
            (request.allocationStatus === CaseAllocationStatus.WAITING
              ? {
                  status: 'Waiting for Allocation',
                  allocatedVehicle: null,
                  allocatedTrailer: null,
                  assignedDriver: null,
                  assignmentStatus: 'PENDING',
                }
              : null),
          slots: allocationSummary,
        },
        queue: {
          status: waitingQueue[0]?.status ?? 'IDLE',
          queueNumber: waitingQueue[0]?.queueNumber ?? null,
          waitingPosition: waitingQueue.length
            ? waitingQueue.findIndex((e) => e.status === 'WAITING') + 1 || null
            : null,
          expectedCallTime: null,
          entries: request.queueEntries.length,
        },
        permit: request.permit
          ? {
              status: request.permit.status,
              permitNumber: request.permit.permitNumber,
              issueDate: request.permit.issueDate,
              expiryDate: request.permit.expiryDate,
              qrCodePlaceholder: request.permit.qrCodeData ?? null,
            }
          : {
              status: 'NOT_ISSUED',
              permitNumber: null,
              issueDate: null,
              expiryDate: null,
              qrCodePlaceholder: null,
            },
        transportDocuments: {
          count: request.transportDocuments.length,
          items: request.transportDocuments.map((d) => ({
            id: d.id,
            documentNumber: d.documentNumber,
            status: d.status,
            generatedDate: d.generatedAt ?? d.issuedAt,
          })),
        },
        tracking: {
          currentStage: request.status,
          estimatedProgress: this.estimateProgress(request.status),
          eventCount: request.trackingEvents.length,
          tripTimelinePlaceholder: 'Tracking will appear when the trip starts',
        },
      },
      auditHistory: auditLogs,
    };
  }

  async update(id: string, dto: UpdateTransportRequestDto, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    this.validation.assertEditable(request.status);

    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (request.companyId !== actor.companyId) {
        throw new ForbiddenException('Access denied');
      }
    }

    const nextCategoryId = dto.cargoCategoryId ?? request.cargoCategoryId;
    const nextVehicleType = dto.vehicleType ?? request.vehicleType;
    const nextWeight =
      dto.weightTons !== undefined
        ? dto.weightTons
        : Number(request.weightTons);
    const nextPickup = dto.pickupLocation ?? request.pickupLocation;
    const nextDestination = dto.destination ?? request.destination;
    const nextDelivery =
      dto.requestedDeliveryDate !== undefined
        ? dto.requestedDeliveryDate
        : request.requestedDeliveryDate;
    const nextArrival =
      dto.estimatedArrivalDate !== undefined
        ? dto.estimatedArrivalDate
        : request.estimatedArrivalDate;

    this.validation.assertDates(nextDelivery, nextArrival);

    if (
      dto.cargoCategoryId !== undefined ||
      dto.vehicleType !== undefined ||
      dto.weightTons !== undefined
    ) {
      await this.validation.assertFleetCompatible({
        cargoCategoryId: nextCategoryId,
        vehicleType: nextVehicleType,
        weightTons: nextWeight,
      });
    }

    if (request.companyId) {
      await this.validation.assertNoDuplicate({
        companyId: request.companyId,
        cargoCategoryId: nextCategoryId,
        pickupLocation: nextPickup,
        destination: nextDestination,
        requestedDeliveryDate: nextDelivery,
        excludeId: id,
      });
    }

    const trucksInput =
      dto.numberOfTrucks !== undefined
        ? dto.numberOfTrucks
        : request.numberOfTrucks;
    const countResolved = this.validation.resolveVehicleCount({
      weightTons: nextWeight,
      vehicleType: nextVehicleType,
      numberOfTrucks: trucksInput,
      vehicleCountOverridden:
        dto.vehicleCountOverridden ?? request.vehicleCountOverridden,
      actorRole: actor.role as Role,
    });

    let recommendedVehicleType = request.recommendedVehicleType ?? nextVehicleType;
    try {
      const rec = await this.compatibility.getRecommendations(nextCategoryId);
      recommendedVehicleType = rec.allowedVehicleTypes.includes(nextVehicleType)
        ? nextVehicleType
        : ((rec.allowedVehicleTypes[0] as typeof nextVehicleType) ??
          nextVehicleType);
    } catch {
      recommendedVehicleType = nextVehicleType;
    }

    const hazardType =
      dto.hazardType !== undefined
        ? dto.hazardType
        : dto.hazardClassification !== undefined
          ? dto.hazardClassification
          : undefined;

    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: {
        cargoName: dto.cargoName,
        cargoCategoryId: dto.cargoCategoryId,
        weightTons: dto.weightTons,
        hazardType,
        hazardClassification:
          dto.hazardClassification !== undefined
            ? dto.hazardClassification
            : dto.hazardType,
        cargoDescription: dto.cargoDescription,
        packagingType: dto.packagingType,
        temperatureRequirement: dto.temperatureRequirement,
        specialHandlingInstructions: dto.specialHandlingInstructions,
        pickupLocation: dto.pickupLocation,
        destination: dto.destination,
        loadingLocation: dto.loadingLocation,
        unloadingLocation: dto.unloadingLocation,
        locationNotes: dto.locationNotes,
        requestedDeliveryDate:
          dto.requestedDeliveryDate !== undefined
            ? dto.requestedDeliveryDate
              ? new Date(dto.requestedDeliveryDate)
              : null
            : undefined,
        estimatedArrivalDate:
          dto.estimatedArrivalDate !== undefined
            ? dto.estimatedArrivalDate
              ? new Date(dto.estimatedArrivalDate)
              : null
            : undefined,
        clearanceCompanyName: dto.clearanceCompanyName,
        clearanceCompanyNumber: dto.clearanceCompanyNumber,
        numberOfTrucks: countResolved.numberOfTrucks,
        recommendedVehicleCount: countResolved.recommended,
        vehicleCountOverridden: countResolved.overridden,
        recommendedVehicleType,
        vehicleType: dto.vehicleType,
        deliveryMethod: dto.deliveryMethod,
        priority: dto.priority,
        customsDeclarationFileId: dto.customsDeclarationFileId,
      },
      include: { cargoCategory: { select: cargoCategorySelect } },
    });

    await this.timeline.record({
      transportRequestId: id,
      eventType: CaseTimelineEventType.UPDATED,
      title: 'Case Updated',
      actorUserId: actor.id,
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportRequest',
      entityId: id,
      userId: actor.id,
    });

    return updated;
  }

  async submit(id: string, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    if (
      request.status !== TransportRequestStatus.DRAFT &&
      request.status !== TransportRequestStatus.RETURNED_FOR_REVISION
    ) {
      throw new BadRequestException(
        'Only DRAFT or RETURNED_FOR_REVISION cases can be submitted',
      );
    }

    await this.validation.assertReadyToSubmit(id);
    const fromStatus = request.status;

    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: {
        status: TransportRequestStatus.PENDING,
        rejectionReason: null,
        returnNote: null,
      },
    });

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.SUBMIT,
      actorUserId: actor.id,
      fromStatus,
      toStatus: TransportRequestStatus.PENDING,
    });

    await this.notifyControllersAndSupervisors(
      `Case submitted: ${request.caseNumber}`,
      `Transport case ${request.caseNumber} (${request.requestNumber}) awaits review.`,
      `/transport-requests/${id}`,
    );

    return updated;
  }

  async startReview(id: string, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    if (request.status !== TransportRequestStatus.PENDING) {
      throw new BadRequestException('Only SUBMITTED (PENDING) cases can enter review');
    }

    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: { status: TransportRequestStatus.UNDER_REVIEW },
    });

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.START_REVIEW,
      actorUserId: actor.id,
      fromStatus: TransportRequestStatus.PENDING,
      toStatus: TransportRequestStatus.UNDER_REVIEW,
    });

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Case under review',
        `Case ${request.caseNumber} is now under review.`,
        `/transport-requests/${id}`,
      );
    }

    return updated;
  }

  async approve(id: string, actor: AuthUser) {
    const request = await this.findOne(id, actor);

    if (
      request.status !== TransportRequestStatus.PENDING &&
      request.status !== TransportRequestStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException(
        'Only PENDING or UNDER_REVIEW cases can be approved',
      );
    }

    if (
      (request.hazardType || request.hazardClassification) &&
      actor.role === Role.CONTROLLER
    ) {
      throw new ForbiddenException(
        'Hazardous loads require SUPERVISOR approval',
      );
    }

    const fromStatus = request.status;
    const expiryDays = this.config.get<number>('app.permitExpiryDays') ?? 7;
    const companyRatio =
      this.config.get<number>('app.allocationCompanyRatio') ?? 70;
    const individualRatio =
      this.config.get<number>('app.allocationIndividualRatio') ?? 30;

    this.assertAllocationRatios(companyRatio, individualRatio);

    const companySlots = Math.floor(
      (request.numberOfTrucks * companyRatio) / 100,
    );
    const individualSlots = request.numberOfTrucks - companySlots;

    const permitNumber = await this.nextPermitNumber();
    const issueDate = new Date();
    const expiryDate = new Date(issueDate);
    expiryDate.setDate(expiryDate.getDate() + expiryDays);

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.transportRequest.update({
        where: { id },
        data: {
          status: TransportRequestStatus.APPROVED,
          allocationStatus: CaseAllocationStatus.WAITING,
          readyForQueue: false,
        },
      });

      const permit = await tx.permit.create({
        data: {
          permitNumber,
          transportRequestId: id,
          issueDate,
          expiryDate,
          status: PermitStatus.GENERATED,
          generatedAt: issueDate,
        },
      });

      const slotData = [];
      for (let i = 1; i <= companySlots; i++) {
        slotData.push({
          transportRequestId: id,
          slotIndex: i,
          allocationSource: AllocationSource.COMPANY,
          status: SlotStatus.PENDING_ASSIGNMENT,
        });
      }
      for (let i = 1; i <= individualSlots; i++) {
        slotData.push({
          transportRequestId: id,
          slotIndex: companySlots + i,
          allocationSource: AllocationSource.INDIVIDUAL,
          status: SlotStatus.PENDING_ASSIGNMENT,
        });
      }
      if (slotData.length) {
        await tx.requestVehicleSlot.createMany({ data: slotData });
      }

      const companySlotRows = await tx.requestVehicleSlot.findMany({
        where: {
          transportRequestId: id,
          allocationSource: AllocationSource.COMPANY,
        },
        orderBy: { slotIndex: 'asc' },
      });

      if (companySlotRows.length) {
        await tx.vehicleAllocation.createMany({
          data: companySlotRows.map((slot, index) => ({
            transportRequestId: id,
            slotId: slot.id,
            lineIndex: index + 1,
            status: AllocationLineStatus.WAITING,
          })),
        });
      }

      return {
        updated,
        permit,
        companySlots,
        individualSlots,
        allocationLines: companySlotRows.length,
      };
    });

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.APPROVE,
      actorUserId: actor.id,
      fromStatus,
      toStatus: TransportRequestStatus.APPROVED,
      metadata: {
        companySlots: result.companySlots,
        individualSlots: result.individualSlots,
        permitNumber,
        allocationLines: result.allocationLines,
      },
    });

    await this.timeline.record({
      transportRequestId: id,
      eventType: CaseTimelineEventType.PERMIT_GENERATED,
      title: 'Permit Generated',
      body: `Permit ${permitNumber} generated (not yet activated)`,
      actorUserId: actor.id,
      metadata: { permitNumber, status: PermitStatus.GENERATED },
    });

    if (result.allocationLines > 0) {
      await this.timeline.record({
        transportRequestId: id,
        eventType: CaseTimelineEventType.ALLOCATION_STARTED,
        title: 'Allocation started',
        body: `${result.allocationLines} company allocation line(s) created`,
        actorUserId: actor.id,
        metadata: { allocationLines: result.allocationLines },
      });
    }

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Case approved',
        `Case ${request.caseNumber} was approved. Permit ${permitNumber} generated and awaits activation.`,
        `/transport-requests/${id}`,
      );
    }

    return this.findOne(id);
  }

  async reject(id: string, dto: RejectRequestDto, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    if (
      request.status !== TransportRequestStatus.PENDING &&
      request.status !== TransportRequestStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException(
        'Only PENDING or UNDER_REVIEW cases can be rejected',
      );
    }

    const fromStatus = request.status;
    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: {
        status: TransportRequestStatus.REJECTED,
        rejectionReason: dto.reason,
      },
    });

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.REJECT,
      actorUserId: actor.id,
      fromStatus,
      toStatus: TransportRequestStatus.REJECTED,
      reason: dto.reason,
    });

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Case rejected',
        `Case ${request.caseNumber} was rejected: ${dto.reason}`,
        `/transport-requests/${id}`,
      );
    }

    return updated;
  }

  async returnToDraft(
    id: string,
    dto: ReturnToDraftDto,
    actor: AuthUser,
  ) {
    const request = await this.findOne(id, actor);
    if (
      request.status !== TransportRequestStatus.PENDING &&
      request.status !== TransportRequestStatus.UNDER_REVIEW &&
      request.status !== TransportRequestStatus.REJECTED
    ) {
      throw new BadRequestException(
        'Only PENDING, UNDER_REVIEW, or REJECTED cases can be returned for revision',
      );
    }

    const fromStatus = request.status;
    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: {
        status: TransportRequestStatus.RETURNED_FOR_REVISION,
        rejectionReason: null,
        returnNote: dto.note || dto.reason || null,
      },
    });

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.RETURN,
      actorUserId: actor.id,
      fromStatus,
      toStatus: TransportRequestStatus.RETURNED_FOR_REVISION,
      comment: dto.note,
      reason: dto.reason || dto.note,
    });

    if (request.createdById) {
      await this.notifications.notify(
        request.createdById,
        'Case returned for revision',
        `Case ${request.caseNumber} was returned: ${dto.note || dto.reason || 'Please revise'}`,
        `/transport-requests/${id}`,
      );
    }

    return updated;
  }

  async cancel(id: string, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    const cancellable: TransportRequestStatus[] = [
      TransportRequestStatus.DRAFT,
      TransportRequestStatus.PENDING,
      TransportRequestStatus.UNDER_REVIEW,
      TransportRequestStatus.RETURNED_FOR_REVISION,
      TransportRequestStatus.APPROVED,
      TransportRequestStatus.ASSIGNED,
    ];
    if (!cancellable.includes(request.status)) {
      throw new BadRequestException(
        'Case cannot be cancelled in its current status',
      );
    }

    const fromStatus = request.status;
    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: { status: TransportRequestStatus.CANCELLED },
    });

    if (request.permit) {
      await this.prisma.permit.update({
        where: { id: request.permit.id },
        data: {
          status: PermitStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      });
      await this.timeline.record({
        transportRequestId: id,
        eventType: CaseTimelineEventType.PERMIT_CANCELLED,
        title: 'Permit Cancelled',
        body: `Permit ${request.permit.permitNumber} cancelled with the case`,
        actorUserId: actor.id,
        metadata: { permitId: request.permit.id },
      });
    }

    await this.approvals.record({
      transportRequestId: id,
      action: CaseApprovalActionType.CANCEL,
      actorUserId: actor.id,
      fromStatus,
      toStatus: TransportRequestStatus.CANCELLED,
    });

    if (request.createdById && request.createdById !== actor.id) {
      await this.notifications.notify(
        request.createdById,
        'Case cancelled',
        `Case ${request.caseNumber} was cancelled.`,
        `/transport-requests/${id}`,
      );
    }

    return updated;
  }

  async forceComplete(id: string, actor: AuthUser) {
    const request = await this.findOne(id, actor);
    const updated = await this.prisma.transportRequest.update({
      where: { id },
      data: { status: TransportRequestStatus.COMPLETED },
    });
    if (request.permit) {
      await this.prisma.permit.update({
        where: { id: request.permit.id },
        data: {
          status: PermitStatus.USED,
          usedAt: new Date(),
        },
      });
      await this.timeline.record({
        transportRequestId: id,
        eventType: CaseTimelineEventType.PERMIT_USED,
        title: 'Permit Used',
        body: `Permit ${request.permit.permitNumber} marked used`,
        actorUserId: actor.id,
        metadata: { permitId: request.permit.id },
      });
    }
    await this.timeline.record({
      transportRequestId: id,
      eventType: CaseTimelineEventType.TRIP_COMPLETED,
      title: 'Trip Completed',
      body: 'Force completed by operations',
      actorUserId: actor.id,
    });
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportRequest',
      entityId: id,
      userId: actor.id,
      metadata: { status: 'COMPLETED', forced: true },
    });
    return updated;
  }

  async listTimeline(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    return this.timeline.list(id);
  }

  async listApprovalHistory(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    return this.approvals.list(id);
  }

  async listAttachments(id: string, actor: AuthUser) {
    await this.findOne(id, actor);
    return this.prisma.transportCaseAttachment.findMany({
      where: { transportRequestId: id },
      include: {
        file: true,
        uploadedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addAttachment(
    id: string,
    dto: CreateCaseAttachmentDto,
    actor: AuthUser,
  ) {
    const request = await this.findOne(id, actor);
    const companyEditable =
      request.status === TransportRequestStatus.DRAFT ||
      request.status === TransportRequestStatus.RETURNED_FOR_REVISION;
    const opsEditable =
      companyEditable ||
      request.status === TransportRequestStatus.PENDING ||
      request.status === TransportRequestStatus.UNDER_REVIEW;
    const isOps =
      actor.role === Role.ADMIN ||
      actor.role === Role.CONTROLLER ||
      actor.role === Role.SUPERVISOR;
    if (isOps ? !opsEditable : !companyEditable) {
      throw new BadRequestException(
        'Attachments cannot be modified in the current case status',
      );
    }

    const file = await this.prisma.fileObject.findUnique({
      where: { id: dto.fileId },
    });
    if (!file) throw new BadRequestException('File not found');

    const attachment = await this.prisma.transportCaseAttachment.create({
      data: {
        transportRequestId: id,
        fileId: dto.fileId,
        documentType: dto.documentType,
        notes: dto.notes,
        uploadedById: actor.id,
      },
      include: {
        file: true,
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    if (
      dto.documentType === CaseAttachmentType.CUSTOMS_DECLARATION &&
      !request.customsDeclarationFileId
    ) {
      await this.prisma.transportRequest.update({
        where: { id },
        data: { customsDeclarationFileId: dto.fileId },
      });
    }

    await this.timeline.record({
      transportRequestId: id,
      eventType: CaseTimelineEventType.ATTACHMENT_UPLOADED,
      title: 'Attachment Uploaded',
      body: `${dto.documentType}: ${file.originalName}`,
      actorUserId: actor.id,
      metadata: {
        attachmentId: attachment.id,
        documentType: dto.documentType,
        fileId: dto.fileId,
      },
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportRequest',
      entityId: id,
      userId: actor.id,
      metadata: {
        attachmentUploaded: true,
        documentType: dto.documentType,
        fileId: dto.fileId,
      },
    });

    if (
      request.status === TransportRequestStatus.PENDING ||
      request.status === TransportRequestStatus.UNDER_REVIEW
    ) {
      await this.notifyControllersAndSupervisors(
        `Attachment on ${request.caseNumber}`,
        `New ${dto.documentType} uploaded for case ${request.caseNumber}.`,
        `/transport-requests/${id}`,
      );
    }

    return attachment;
  }

  async updateAttachment(
    id: string,
    attachmentId: string,
    dto: UpdateCaseAttachmentDto,
    actor: AuthUser,
  ) {
    await this.findOne(id, actor);
    const existing = await this.prisma.transportCaseAttachment.findFirst({
      where: { id: attachmentId, transportRequestId: id },
    });
    if (!existing) throw new NotFoundException('Attachment not found');

    return this.prisma.transportCaseAttachment.update({
      where: { id: attachmentId },
      data: {
        status: dto.status,
        notes: dto.notes,
      },
      include: {
        file: true,
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });
  }

  async dashboardStats() {
    const [
      companies,
      vehicles,
      requests,
      pending,
      approved,
      rejected,
      completed,
      active,
    ] = await this.prisma.$transaction([
      this.prisma.company.count({ where: { deletedAt: null } }),
      this.prisma.vehicle.count({ where: { deletedAt: null } }),
      this.prisma.transportRequest.count({ where: { deletedAt: null } }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          status: {
            in: [
              TransportRequestStatus.PENDING,
              TransportRequestStatus.UNDER_REVIEW,
            ],
          },
        },
      }),
      this.prisma.transportRequest.count({
        where: { deletedAt: null, status: TransportRequestStatus.APPROVED },
      }),
      this.prisma.transportRequest.count({
        where: { deletedAt: null, status: TransportRequestStatus.REJECTED },
      }),
      this.prisma.transportRequest.count({
        where: { deletedAt: null, status: TransportRequestStatus.COMPLETED },
      }),
      this.prisma.transportRequest.count({
        where: {
          deletedAt: null,
          status: {
            in: [
              TransportRequestStatus.ASSIGNED,
              TransportRequestStatus.LOADING,
              TransportRequestStatus.IN_TRANSIT,
            ],
          },
        },
      }),
    ]);

    return {
      totalCompanies: companies,
      totalVehicles: vehicles,
      totalDrivers: await this.prisma.user.count({
        where: {
          role: { in: [Role.DRIVER, Role.INDIVIDUAL_CARRIER] },
          deletedAt: null,
        },
      }),
      transportRequests: requests,
      pendingRequests: pending,
      approvedRequests: approved,
      rejectedRequests: rejected,
      completedTrips: completed,
      activeTrips: active,
    };
  }

  private estimateProgress(status: TransportRequestStatus): number {
    const order: TransportRequestStatus[] = [
      TransportRequestStatus.DRAFT,
      TransportRequestStatus.PENDING,
      TransportRequestStatus.UNDER_REVIEW,
      TransportRequestStatus.APPROVED,
      TransportRequestStatus.ASSIGNED,
      TransportRequestStatus.LOADING,
      TransportRequestStatus.IN_TRANSIT,
      TransportRequestStatus.DELIVERED,
      TransportRequestStatus.COMPLETED,
    ];
    const idx = order.indexOf(status);
    if (idx < 0) return 0;
    return Math.round((idx / (order.length - 1)) * 100);
  }

  private async notifyControllersAndSupervisors(
    title: string,
    body: string,
    link: string,
  ) {
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: UserStatus.ACTIVE,
        role: { in: [Role.CONTROLLER, Role.SUPERVISOR, Role.ADMIN] },
      },
      select: { id: true },
    });
    await Promise.all(
      users.map((u) => this.notifications.notify(u.id, title, body, link)),
    );
  }

  private assertAllocationRatios(companyRatio: number, individualRatio: number) {
    const validInteger = (value: number) =>
      Number.isInteger(value) && value >= 0 && value <= 100;

    if (!validInteger(companyRatio) || !validInteger(individualRatio)) {
      throw new BadRequestException(
        'Allocation ratios must be integers between 0 and 100',
      );
    }
    if (companyRatio + individualRatio !== 100) {
      throw new BadRequestException(
        'ALLOCATION_COMPANY_RATIO and ALLOCATION_INDIVIDUAL_RATIO must sum to 100',
      );
    }
  }

  private async nextRequestNumber() {
    const count = await this.prisma.transportRequest.count();
    const year = new Date().getFullYear();
    return `TR-${year}-${String(count + 1).padStart(6, '0')}`;
  }

  private async nextCaseNumber() {
    const count = await this.prisma.transportRequest.count();
    const year = new Date().getFullYear();
    return `TC-${year}-${String(count + 1).padStart(6, '0')}`;
  }

  private async nextPermitNumber() {
    const count = await this.prisma.permit.count();
    const year = new Date().getFullYear();
    return `PR-${year}-${String(count + 1).padStart(6, '0')}`;
  }
}

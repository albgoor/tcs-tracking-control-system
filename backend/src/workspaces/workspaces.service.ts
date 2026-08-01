import { BadRequestException, Injectable } from '@nestjs/common';
import {
  PermitStatus,
  Prisma,
  Role,
  SlotStatus,
  TransportDocumentStatus,
  TransportRequestStatus,
} from '@prisma/client';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';
import { PrismaService } from '../prisma/prisma.service';

const ACTIVE_CASE_STATUSES: TransportRequestStatus[] = [
  TransportRequestStatus.APPROVED,
  TransportRequestStatus.ASSIGNED,
  TransportRequestStatus.LOADING,
  TransportRequestStatus.IN_TRANSIT,
];

const ACTIVE_PERMIT_STATUSES: PermitStatus[] = [
  PermitStatus.GENERATED,
  PermitStatus.ISSUED,
  PermitStatus.ACTIVATED,
  PermitStatus.ACTIVE,
];

const ACTIVE_DOCUMENT_STATUSES: TransportDocumentStatus[] = [
  TransportDocumentStatus.PREPARED,
  TransportDocumentStatus.GENERATED,
  TransportDocumentStatus.PRINTED,
  TransportDocumentStatus.ISSUED,
  TransportDocumentStatus.IN_USE,
];

const ACTIVE_SLOT_STATUSES: SlotStatus[] = [
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.READY_FOR_LOADING,
  SlotStatus.DOCUMENT_ISSUED,
];

const vehicleInclude = {
  trailer: true,
  slots: {
    where: { status: { in: ACTIVE_SLOT_STATUSES } },
    take: 1,
    orderBy: { updatedAt: 'desc' as const },
    include: {
      transportRequest: {
        select: { id: true, caseNumber: true, status: true },
      },
      driverUser: {
        select: { id: true, fullName: true },
      },
    },
  },
};

const caseInclude = {
  cargoCategory: { select: { code: true, nameEn: true, nameAr: true } },
  slots: {
    where: { status: { not: SlotStatus.CANCELLED } },
    select: {
      id: true,
      status: true,
      vehicle: { select: { id: true, plateNumber: true } },
      driverUser: { select: { id: true, fullName: true } },
    },
  },
  permit: { select: { id: true, permitNumber: true, status: true, expiryDate: true } },
};

@Injectable()
export class CompanyWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  private companyId(actor: AuthUser) {
    if (!actor.companyId) {
      throw new BadRequestException('Transport company account is missing companyId');
    }
    return actor.companyId;
  }

  async workspace(actor: AuthUser) {
    const companyId = this.companyId(actor);
    const companyWhere = { companyId, deletedAt: null };
    const [company, activeDrivers, activeVehicles, activeCases, pendingCases, activePermits, activeDocuments, vehiclesInOperation, queueRelated] =
      await Promise.all([
        this.prisma.company.findFirstOrThrow({ where: { id: companyId, deletedAt: null } }),
        this.prisma.user.count({
          where: { ...companyWhere, role: Role.DRIVER, status: 'ACTIVE', driverStatus: 'ACTIVE' },
        }),
        this.prisma.vehicle.count({ where: { ...companyWhere, status: 'ACTIVE' } }),
        this.prisma.transportRequest.count({
          where: { ...companyWhere, status: { in: ACTIVE_CASE_STATUSES } },
        }),
        this.prisma.transportRequest.count({
          where: { ...companyWhere, status: { in: [TransportRequestStatus.PENDING, TransportRequestStatus.UNDER_REVIEW, TransportRequestStatus.RETURNED_FOR_REVISION] } },
        }),
        this.prisma.permit.count({
          where: { transportRequest: { ...companyWhere, status: { in: ACTIVE_CASE_STATUSES } }, status: { in: ACTIVE_PERMIT_STATUSES } },
        }),
        this.prisma.transportDocument.count({
          where: {
            OR: [{ companyId }, { vehicle: { companyId } }],
            status: { in: ACTIVE_DOCUMENT_STATUSES },
          },
        }),
        this.prisma.requestVehicleSlot.count({
          where: { vehicle: { companyId, deletedAt: null }, status: { not: SlotStatus.CANCELLED } },
        }),
        this.prisma.vehicle.count({ where: { ...companyWhere, queuePositionAt: { not: null } } }),
      ]);

    return {
      company,
      counts: { activeDrivers, activeVehicles, activeCases, pendingCases, activePermits, activeDocuments },
      vehiclesInOperation,
      queueRelated,
    };
  }

  async drivers(actor: AuthUser) {
    const companyId = this.companyId(actor);
    return this.prisma.user.findMany({
      where: { companyId, role: Role.DRIVER, deletedAt: null },
      take: 100,
      orderBy: { fullName: 'asc' },
      select: {
        id: true, fullName: true, email: true, phone: true, licenseNumber: true,
        licenseExpiryDate: true, status: true, driverStatus: true,
        assignedSlots: {
          where: { status: { in: ACTIVE_SLOT_STATUSES } },
          take: 1,
          orderBy: { updatedAt: 'desc' },
          select: {
            vehicle: { select: { plateNumber: true } },
            transportRequest: { select: { caseNumber: true } },
          },
        },
      },
    });
  }

  async vehicles(actor: AuthUser) {
    return this.prisma.vehicle.findMany({
      where: { companyId: this.companyId(actor), deletedAt: null },
      include: vehicleInclude,
      orderBy: { plateNumber: 'asc' },
      take: 100,
    });
  }

  async cases(actor: AuthUser) {
    return this.prisma.transportRequest.findMany({
      where: { companyId: this.companyId(actor), deletedAt: null },
      include: caseInclude,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async permits(actor: AuthUser) {
    return this.prisma.permit.findMany({
      where: { transportRequest: { companyId: this.companyId(actor), deletedAt: null } },
      include: { transportRequest: { select: { id: true, caseNumber: true, status: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async documents(actor: AuthUser) {
    const companyId = this.companyId(actor);
    return this.prisma.transportDocument.findMany({
      where: { OR: [{ companyId }, { vehicle: { companyId } }] },
      include: {
        vehicle: { select: { id: true, plateNumber: true } },
        driverUser: { select: { id: true, fullName: true } },
        transportRequest: { select: { id: true, caseNumber: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async history(actor: AuthUser) {
    const companyId = this.companyId(actor);
    const [users, vehicles, cases] = await Promise.all([
      this.prisma.user.findMany({ where: { companyId, deletedAt: null }, select: { id: true } }),
      this.prisma.vehicle.findMany({ where: { companyId, deletedAt: null }, select: { id: true } }),
      this.prisma.transportRequest.findMany({ where: { companyId, deletedAt: null }, select: { id: true } }),
    ]);
    const entityIds = [companyId, ...vehicles.map((vehicle) => vehicle.id), ...cases.map((transportCase) => transportCase.id)];
    const [auditLogs, vehicleHistory] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: {
          OR: [
            { userId: { in: users.map((user) => user.id) } },
            { entityId: { in: entityIds } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.vehicleHistoryLog.findMany({
        where: { vehicleId: { in: vehicles.map((vehicle) => vehicle.id) } },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      }),
    ]);
    return { auditLogs, vehicleHistory };
  }
}

@Injectable()
export class DriverWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  private companyId(actor: AuthUser) {
    if (!actor.companyId) throw new BadRequestException('Driver account is missing companyId');
    return actor.companyId;
  }

  async workspace(actor: AuthUser) {
    const companyId = this.companyId(actor);
    const [profile, company, assignment, permit, document] = await Promise.all([
      this.prisma.user.findFirstOrThrow({
        where: { id: actor.id, role: Role.DRIVER, deletedAt: null },
        select: { id: true, fullName: true, email: true, phone: true, licenseNumber: true, licenseExpiryDate: true, status: true, driverStatus: true },
      }),
      this.prisma.company.findFirstOrThrow({ where: { id: companyId, deletedAt: null } }),
      this.prisma.requestVehicleSlot.findFirst({
        where: { driverUserId: actor.id, status: { in: ACTIVE_SLOT_STATUSES } },
        orderBy: { updatedAt: 'desc' },
        include: {
          vehicle: { select: { id: true, plateNumber: true } },
          transportRequest: { select: { id: true, caseNumber: true, status: true } },
        },
      }),
      this.prisma.permit.findFirst({
        where: {
          status: { in: ACTIVE_PERMIT_STATUSES },
          transportRequest: {
            OR: [
              { slots: { some: { driverUserId: actor.id, status: { not: SlotStatus.CANCELLED } } } },
              { transportDocuments: { some: { driverUserId: actor.id } } },
            ],
          },
        },
        orderBy: { updatedAt: 'desc' },
        include: { transportRequest: { select: { id: true, caseNumber: true } } },
      }),
      this.prisma.transportDocument.findFirst({
        where: { driverUserId: actor.id, status: { in: ACTIVE_DOCUMENT_STATUSES } },
        orderBy: { updatedAt: 'desc' },
        include: { vehicle: { select: { plateNumber: true } }, transportRequest: { select: { caseNumber: true } } },
      }),
    ]);
    return { profile, company, currentAssignment: assignment, currentPermit: permit, currentDocument: document };
  }

  async assignments(actor: AuthUser) {
    this.companyId(actor);
    return this.prisma.requestVehicleSlot.findMany({
      where: { driverUserId: actor.id },
      include: {
        vehicle: { select: { id: true, plateNumber: true } },
        transportRequest: { select: { id: true, caseNumber: true, status: true } },
        transportDocument: { select: { id: true, documentNumber: true, status: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async permits(actor: AuthUser) {
    this.companyId(actor);
    return this.prisma.permit.findMany({
      where: {
        transportRequest: {
          OR: [
            { slots: { some: { driverUserId: actor.id } } },
            { transportDocuments: { some: { driverUserId: actor.id } } },
          ],
        },
      },
      include: { transportRequest: { select: { id: true, caseNumber: true, status: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async documents(actor: AuthUser) {
    this.companyId(actor);
    return this.prisma.transportDocument.findMany({
      where: { driverUserId: actor.id },
      include: { vehicle: { select: { id: true, plateNumber: true } }, transportRequest: { select: { id: true, caseNumber: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async history(actor: AuthUser) {
    this.companyId(actor);
    const assignments = await this.prisma.requestVehicleSlot.findMany({
      where: { driverUserId: actor.id, vehicleId: { not: null } },
      select: { vehicleId: true },
    });
    const vehicleIds = assignments.flatMap((assignment) => assignment.vehicleId ? [assignment.vehicleId] : []);
    const [allocationHistory, vehicleHistory] = await Promise.all([
      this.prisma.vehicleAllocationHistory.findMany({
        where: { OR: [{ previousDriverId: actor.id }, { newDriverId: actor.id }] },
        include: { transportRequest: { select: { id: true, caseNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.vehicleHistoryLog.findMany({
        where: { vehicleId: { in: vehicleIds } },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      }),
    ]);
    return { allocationHistory, vehicleHistory };
  }
}

@Injectable()
export class IndividualWorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ResourceAccessService,
  ) {}

  private casesWhere(actor: AuthUser): Prisma.TransportRequestWhereInput {
    return this.access.caseListWhere(actor);
  }

  async workspace(actor: AuthUser) {
    const casesWhere = this.casesWhere(actor);
    const [profile, vehicleCount, activeCase, queuedVehicles, offers] = await Promise.all([
      this.prisma.user.findFirstOrThrow({
        where: { id: actor.id, role: Role.INDIVIDUAL_CARRIER, deletedAt: null },
        select: { id: true, fullName: true, email: true, phone: true, status: true },
      }),
      this.prisma.vehicle.count({ where: { ownerUserId: actor.id, deletedAt: null } }),
      this.prisma.transportRequest.findFirst({
        where: { AND: [casesWhere, { status: { in: ACTIVE_CASE_STATUSES } }] },
        include: caseInclude,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.vehicle.findMany({
        where: { ownerUserId: actor.id, deletedAt: null, queuePositionAt: { not: null } },
        select: { id: true, plateNumber: true, vehicleType: true, queuePositionAt: true },
        orderBy: { queuePositionAt: 'asc' },
      }),
      this.prisma.queueOffer.count({ where: { driverUserId: actor.id, status: 'PENDING' } }),
    ]);
    return { profile, vehicleCount, activeCase, queue: { queuedVehicles, pendingOffers: offers } };
  }

  async vehicles(actor: AuthUser) {
    return this.prisma.vehicle.findMany({
      where: { ownerUserId: actor.id, deletedAt: null },
      include: vehicleInclude,
      orderBy: { plateNumber: 'asc' },
      take: 100,
    });
  }

  async cases(actor: AuthUser) {
    return this.prisma.transportRequest.findMany({
      where: this.casesWhere(actor),
      include: caseInclude,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async queue(actor: AuthUser) {
    const vehicleWhere = { ownerUserId: actor.id, deletedAt: null };
    const [vehicles, offers, cancellations] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: vehicleWhere,
        select: { id: true, plateNumber: true, vehicleType: true, queuePositionAt: true, queueCancelCount: true, lastQueueCancelAt: true },
        orderBy: { queuePositionAt: 'asc' },
      }),
      this.prisma.queueOffer.findMany({
        where: { OR: [{ driverUserId: actor.id }, { vehicle: vehicleWhere }] },
        include: { vehicle: { select: { plateNumber: true } }, transportRequest: { select: { caseNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.vehicleQueueCancellation.findMany({
        where: { vehicle: vehicleWhere },
        include: { vehicle: { select: { plateNumber: true } }, transportRequest: { select: { caseNumber: true } } },
        orderBy: { cancelledAt: 'desc' },
        take: 50,
      }),
    ]);
    return { vehicles, offers, recentCancellations: cancellations };
  }

  async permits(actor: AuthUser) {
    return this.prisma.permit.findMany({
      where: { transportRequest: this.casesWhere(actor) },
      include: { transportRequest: { select: { id: true, caseNumber: true, status: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async documents(actor: AuthUser) {
    return this.prisma.transportDocument.findMany({
      where: { vehicle: { ownerUserId: actor.id, deletedAt: null } },
      include: { vehicle: { select: { id: true, plateNumber: true } }, transportRequest: { select: { id: true, caseNumber: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  async history(actor: AuthUser) {
    return this.prisma.vehicleHistoryLog.findMany({
      where: { vehicle: { ownerUserId: actor.id, deletedAt: null } },
      orderBy: { occurredAt: 'desc' },
      take: 50,
    });
  }
}

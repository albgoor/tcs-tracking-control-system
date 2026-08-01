import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AllocationSource,
  Prisma,
  Role,
  SlotStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

const ACTIVE_SLOT: SlotStatus[] = [
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.READY_FOR_LOADING,
  SlotStatus.DOCUMENT_ISSUED,
];

@Injectable()
export class ResourceAccessService {
  constructor(private readonly prisma: PrismaService) {}

  isAuthority(actor: AuthUser) {
    return (
      actor.role === Role.ADMIN ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.CONTROLLER
    );
  }

  isLogistics(actor: AuthUser) {
    return (
      actor.role === Role.ADMIN ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.LOGISTICS_OPERATOR
    );
  }

  isOpsReader(actor: AuthUser) {
    return this.isAuthority(actor) || actor.role === Role.LOGISTICS_OPERATOR;
  }

  assertCanManageQueueOps(actor: AuthUser) {
    if (!this.isLogistics(actor)) {
      throw new ForbiddenException('Queue operations require logistics role');
    }
  }

  /** Queue ops center: logistics roles (unscoped) plus tenant carriers (scoped). */
  canViewQueueOpsCenter(actor: AuthUser) {
    return (
      this.isLogistics(actor) ||
      actor.role === Role.TRANSPORT_COMPANY ||
      actor.role === Role.INDIVIDUAL_CARRIER
    );
  }

  assertCanViewQueueOpsCenter(actor: AuthUser) {
    if (!this.canViewQueueOpsCenter(actor)) {
      throw new ForbiddenException('Cannot view queue operations center');
    }
  }

  /**
   * Tenant scope for queue ops board/dashboard/detail lists.
   * `null` means unscoped (ops roles see everything).
   */
  queueOpsListScope(
    actor: AuthUser,
  ): { companyId?: string; ownerUserId?: string; driverUserId?: string } | null {
    if (this.isLogistics(actor)) {
      return null;
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return { companyId: actor.companyId };
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return { ownerUserId: actor.id, driverUserId: actor.id };
    }
    throw new ForbiddenException('Cannot view queue operations center');
  }

  assertCanUseIndividualQueue(actor: AuthUser) {
    if (actor.role !== Role.INDIVIDUAL_CARRIER && actor.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Only individual carriers may use the individual queue',
      );
    }
  }

  assertCanMutateDocument(actor: AuthUser) {
    if (!this.isLogistics(actor)) {
      throw new ForbiddenException(
        'Document lifecycle requires logistics operator',
      );
    }
  }

  assertCanMutatePermit(actor: AuthUser) {
    if (
      actor.role !== Role.ADMIN &&
      actor.role !== Role.SUPERVISOR &&
      actor.role !== Role.CONTROLLER
    ) {
      throw new ForbiddenException('Permit actions require authority role');
    }
  }

  async assertCanViewCompany(companyId: string, actor: AuthUser) {
    if (this.isOpsReader(actor)) return;
    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      actor.companyId === companyId
    ) {
      return;
    }
    if (actor.role === Role.DRIVER && actor.companyId === companyId) {
      return;
    }
    throw new NotFoundException('Company not found');
  }

  async assertCanManageCompanyDriver(driverUserId: string, actor: AuthUser) {
    if (actor.role === Role.ADMIN || actor.role === Role.SUPERVISOR) return;
    if (actor.role !== Role.TRANSPORT_COMPANY || !actor.companyId) {
      throw new ForbiddenException('Cannot manage drivers');
    }
    const driver = await this.prisma.user.findFirst({
      where: {
        id: driverUserId,
        deletedAt: null,
        role: Role.DRIVER,
        companyId: actor.companyId,
      },
      select: { id: true },
    });
    if (!driver) throw new NotFoundException('Driver not found');
  }

  async assertCanViewVehicle(vehicleId: string, actor: AuthUser) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, deletedAt: null },
      select: { id: true, companyId: true, ownerUserId: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found');

    if (this.isOpsReader(actor)) return vehicle;
    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      vehicle.companyId === actor.companyId
    ) {
      return vehicle;
    }
    if (
      actor.role === Role.INDIVIDUAL_CARRIER &&
      vehicle.ownerUserId === actor.id
    ) {
      return vehicle;
    }
    if (actor.role === Role.DRIVER) {
      const assigned = await this.prisma.requestVehicleSlot.findFirst({
        where: {
          vehicleId,
          driverUserId: actor.id,
          status: { in: ACTIVE_SLOT },
        },
        select: { id: true },
      });
      if (assigned) return vehicle;
    }
    throw new NotFoundException('Vehicle not found');
  }

  async assertCanManageVehicle(vehicleId: string, actor: AuthUser) {
    if (actor.role === Role.ADMIN || actor.role === Role.SUPERVISOR) {
      return this.assertCanViewVehicle(vehicleId, actor);
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      const v = await this.assertCanViewVehicle(vehicleId, actor);
      return v;
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return this.assertCanViewVehicle(vehicleId, actor);
    }
    throw new ForbiddenException('Cannot manage vehicle');
  }

  async assertCanViewCase(transportRequestId: string, actor: AuthUser) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
      select: {
        id: true,
        companyId: true,
        createdById: true,
      },
    });
    if (!request) throw new NotFoundException('Transport request not found');

    if (this.isOpsReader(actor)) return request;

    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      request.companyId === actor.companyId
    ) {
      return request;
    }

    if (actor.role === Role.DRIVER) {
      const assigned = await this.prisma.requestVehicleSlot.findFirst({
        where: {
          transportRequestId,
          driverUserId: actor.id,
          allocationSource: AllocationSource.COMPANY,
          status: { not: SlotStatus.CANCELLED },
        },
        select: { id: true },
      });
      if (assigned && request.companyId === actor.companyId) return request;
    }

    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      if (request.createdById === actor.id) return request;
      const involved = await this.prisma.requestVehicleSlot.findFirst({
        where: {
          transportRequestId,
          OR: [
            { driverUserId: actor.id },
            { vehicle: { ownerUserId: actor.id } },
          ],
        },
        select: { id: true },
      });
      if (involved) return request;
      const inQueue = await this.prisma.queueEntry.findFirst({
        where: { transportRequestId, driverUserId: actor.id },
        select: { id: true },
      });
      if (inQueue) return request;
    }

    throw new NotFoundException('Transport request not found');
  }

  async assertCanSubmitCase(transportRequestId: string, actor: AuthUser) {
    const request = await this.assertCanViewCase(transportRequestId, actor);
    if (actor.role === Role.ADMIN) return request;
    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      request.companyId === actor.companyId
    ) {
      return request;
    }
    if (
      actor.role === Role.INDIVIDUAL_CARRIER &&
      request.createdById === actor.id
    ) {
      return request;
    }
    throw new ForbiddenException('Cannot submit this transport case');
  }

  async assertCanViewPermit(permitId: string, actor: AuthUser) {
    const permit = await this.prisma.permit.findUnique({
      where: { id: permitId },
      select: {
        id: true,
        transportRequestId: true,
        transportRequest: {
          select: { companyId: true, createdById: true },
        },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');

    if (this.isOpsReader(actor) || actor.role === Role.CONTROLLER) {
      return permit;
    }

    await this.assertCanViewCase(permit.transportRequestId, actor);
    return permit;
  }

  async assertCanViewDocument(documentId: string, actor: AuthUser) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        companyId: true,
        driverUserId: true,
        vehicleId: true,
        transportRequestId: true,
        vehicle: { select: { ownerUserId: true, companyId: true } },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    if (this.isOpsReader(actor) || actor.role === Role.CONTROLLER) {
      return doc;
    }
    if (
      actor.role === Role.TRANSPORT_COMPANY &&
      actor.companyId &&
      (doc.companyId === actor.companyId ||
        doc.vehicle.companyId === actor.companyId)
    ) {
      return doc;
    }
    if (actor.role === Role.DRIVER && doc.driverUserId === actor.id) {
      return doc;
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      if (doc.vehicle.ownerUserId === actor.id) return doc;
      await this.assertCanViewCase(doc.transportRequestId, actor);
      return doc;
    }
    throw new NotFoundException('Document not found');
  }

  /** Tenant filter for list endpoints — never trust client companyId for carriers. */
  vehicleListWhere(
    actor: AuthUser,
    query: { companyId?: string; ownerUserId?: string } = {},
  ): Prisma.VehicleWhereInput {
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return { companyId: actor.companyId, deletedAt: null };
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return { ownerUserId: actor.id, deletedAt: null };
    }
    if (actor.role === Role.DRIVER) {
      throw new ForbiddenException('Drivers cannot list the fleet');
    }
    const where: Prisma.VehicleWhereInput = { deletedAt: null };
    if (this.isOpsReader(actor)) {
      if (query.companyId) where.companyId = query.companyId;
      if (query.ownerUserId) where.ownerUserId = query.ownerUserId;
    }
    return where;
  }

  caseListWhere(
    actor: AuthUser,
    query: { companyId?: string } = {},
  ): Prisma.TransportRequestWhereInput {
    const base: Prisma.TransportRequestWhereInput = { deletedAt: null };

    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return { ...base, companyId: actor.companyId };
    }
    if (actor.role === Role.DRIVER) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return {
        ...base,
        companyId: actor.companyId,
        slots: {
          some: {
            driverUserId: actor.id,
            allocationSource: AllocationSource.COMPANY,
            status: { not: SlotStatus.CANCELLED },
          },
        },
      };
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return {
        ...base,
        OR: [
          { createdById: actor.id },
          {
            slots: {
              some: {
                OR: [
                  { driverUserId: actor.id },
                  { vehicle: { ownerUserId: actor.id } },
                ],
              },
            },
          },
          { queueEntries: { some: { driverUserId: actor.id } } },
        ],
      };
    }
    if (this.isOpsReader(actor) && query.companyId) {
      return { ...base, companyId: query.companyId };
    }
    return base;
  }

  companyListWhere(actor: AuthUser): Prisma.CompanyWhereInput {
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return { id: actor.companyId, deletedAt: null };
    }
    if (actor.role === Role.DRIVER || actor.role === Role.INDIVIDUAL_CARRIER) {
      throw new ForbiddenException('Cannot list companies');
    }
    return { deletedAt: null };
  }
}

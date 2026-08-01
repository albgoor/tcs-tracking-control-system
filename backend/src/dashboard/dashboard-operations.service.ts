import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  PermitStatus,
  QueueEntryStatus,
  QueueOfferStatus,
  Role,
  SlotStatus,
  TransportDocumentStatus,
  TransportRequestStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { DashboardOperationsQueryDto } from './dto/dashboard-operations.dto';

@Injectable()
export class DashboardOperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOperations(query: DashboardOperationsQueryDto, actor: AuthUser) {
    const scope = this.resolveScope(actor, query);
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    const range = (field: 'gte' | 'lte', value?: Date) =>
      value ? { [field]: value } : {};

    const caseWhereBase = {
      deletedAt: null as null,
      ...(scope.companyId ? { companyId: scope.companyId } : {}),
      ...(scope.ownerUserId
        ? { createdById: scope.ownerUserId }
        : {}),
      ...(query.vehicleType
        ? { vehicleType: query.vehicleType as VehicleType }
        : {}),
      ...(query.cargoCategoryId
        ? { cargoCategoryId: query.cargoCategoryId }
        : {}),
    };

    const createdRange = {
      ...(from || to
        ? {
            createdAt: {
              ...range('gte', from),
              ...range('lte', to),
            },
          }
        : {}),
    };

    const [
      casesCreated,
      casesApproved,
      casesCompleted,
      permitsIssued,
      permitsActivated,
      permitsUsed,
      docsPrepared,
      docsGenerated,
      docsIssued,
      docsCompleted,
      queueCompleted,
      queueCancelled,
      queueExpired,
      offersNoResponse,
      standingVehicles,
      liveSlots,
      pendingOffers,
    ] = await Promise.all([
      // A — Cases (time: createdAt / status transitions approximated by updatedAt for completed)
      this.prisma.transportRequest.count({
        where: { ...caseWhereBase, ...createdRange },
      }),
      this.prisma.transportRequest.count({
        where: {
          ...caseWhereBase,
          status: {
            in: [
              TransportRequestStatus.APPROVED,
              TransportRequestStatus.ASSIGNED,
              TransportRequestStatus.LOADING,
              TransportRequestStatus.IN_TRANSIT,
              TransportRequestStatus.DELIVERED,
              TransportRequestStatus.COMPLETED,
            ],
          },
          ...(from || to
            ? {
                updatedAt: {
                  ...range('gte', from),
                  ...range('lte', to),
                },
              }
            : {}),
        },
      }),
      this.prisma.transportRequest.count({
        where: {
          ...caseWhereBase,
          status: TransportRequestStatus.COMPLETED,
          ...(from || to
            ? {
                updatedAt: {
                  ...range('gte', from),
                  ...range('lte', to),
                },
              }
            : {}),
        },
      }),
      // B — Permits (time: issuedAt / activatedAt / usedAt)
      this.prisma.permit.count({
        where: {
          status: {
            in: [
              PermitStatus.ISSUED,
              PermitStatus.ACTIVATED,
              PermitStatus.USED,
            ],
          },
          ...(from || to
            ? {
                issuedAt: {
                  ...range('gte', from),
                  ...range('lte', to),
                },
              }
            : {}),
          transportRequest: caseWhereBase,
        },
      }),
      this.prisma.permit.count({
        where: {
          activatedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
          transportRequest: caseWhereBase,
        },
      }),
      this.prisma.permit.count({
        where: {
          usedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
          transportRequest: caseWhereBase,
        },
      }),
      // C — Documents (time: preparedAt / generatedAt / officiallyIssuedAt / completedAt)
      this.prisma.transportDocument.count({
        where: {
          ...(scope.companyId ? { companyId: scope.companyId } : {}),
          ...(scope.ownerUserId
            ? { vehicle: { ownerUserId: scope.ownerUserId } }
            : {}),
          preparedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
        },
      }),
      this.prisma.transportDocument.count({
        where: {
          ...(scope.companyId ? { companyId: scope.companyId } : {}),
          ...(scope.ownerUserId
            ? { vehicle: { ownerUserId: scope.ownerUserId } }
            : {}),
          generatedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
        },
      }),
      this.prisma.transportDocument.count({
        where: {
          ...(scope.companyId ? { companyId: scope.companyId } : {}),
          ...(scope.ownerUserId
            ? { vehicle: { ownerUserId: scope.ownerUserId } }
            : {}),
          officiallyIssuedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
        },
      }),
      this.prisma.transportDocument.count({
        where: {
          status: TransportDocumentStatus.COMPLETED,
          ...(scope.companyId ? { companyId: scope.companyId } : {}),
          ...(scope.ownerUserId
            ? { vehicle: { ownerUserId: scope.ownerUserId } }
            : {}),
          completedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
        },
      }),
      // D — Queue outcomes (time: terminal stamps)
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.COMPLETED,
          completedAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
          transportRequest: caseWhereBase,
        },
      }),
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.CANCELLED,
          cancelledAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
          transportRequest: caseWhereBase,
        },
      }),
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.EXPIRED,
          expiredAt: {
            not: null,
            ...range('gte', from),
            ...range('lte', to),
          },
          transportRequest: caseWhereBase,
        },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: {
            in: [
              QueueOfferStatus.EXPIRED,
              QueueOfferStatus.DECLINED,
              QueueOfferStatus.SKIPPED,
            ],
          },
          ...(from || to
            ? {
                createdAt: {
                  ...range('gte', from),
                  ...range('lte', to),
                },
              }
            : {}),
          transportRequest: caseWhereBase,
        },
      }),
      // Live snapshot (no date filter — point-in-time)
      this.prisma.vehicle.count({
        where: {
          deletedAt: null,
          queuePositionAt: { not: null },
          ...(scope.companyId ? { companyId: scope.companyId } : {}),
          ...(scope.ownerUserId ? { ownerUserId: scope.ownerUserId } : {}),
          ...(query.vehicleType
            ? { vehicleType: query.vehicleType as VehicleType }
            : {}),
        },
      }),
      this.prisma.requestVehicleSlot.count({
        where: {
          status: {
            in: [
              SlotStatus.PRELIMINARY,
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.READY_FOR_LOADING,
              SlotStatus.DOCUMENT_ISSUED,
            ],
          },
          transportRequest: {
            ...caseWhereBase,
            readyForQueue: true,
          },
        },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: QueueOfferStatus.PENDING,
          transportRequest: caseWhereBase,
        },
      }),
    ]);

    return {
      filters: {
        from: from?.toISOString() ?? null,
        to: to?.toISOString() ?? null,
        companyId: scope.companyId ?? query.companyId ?? null,
        vehicleType: query.vehicleType ?? null,
        cargoCategoryId: query.cargoCategoryId ?? null,
        scopedByRole: actor.role,
      },
      timeSemantics: {
        casesCreated: 'TransportRequest.createdAt',
        casesApprovedOrBeyond: 'TransportRequest.updatedAt (approx)',
        casesCompleted: 'TransportRequest.updatedAt (approx)',
        permitsIssued: 'Permit.issuedAt',
        permitsActivated: 'Permit.activatedAt',
        permitsUsed: 'Permit.usedAt',
        documentsPrepared: 'TransportDocument.preparedAt',
        documentsGenerated: 'TransportDocument.generatedAt',
        documentsIssued: 'TransportDocument.officiallyIssuedAt',
        documentsCompleted: 'TransportDocument.completedAt',
        queueCompleted: 'QueueEntry.completedAt',
        queueCancelled: 'QueueEntry.cancelledAt',
        queueExpired: 'QueueEntry.expiredAt',
        offersNoResponse: 'QueueOffer.createdAt',
        liveSnapshot: 'point-in-time (ignores from/to)',
      },
      sectionA_cases: {
        created: casesCreated,
        approvedOrBeyond: casesApproved,
        completed: casesCompleted,
      },
      sectionB_permits: {
        issued: permitsIssued,
        activated: permitsActivated,
        used: permitsUsed,
      },
      sectionC_documents: {
        prepared: docsPrepared,
        generated: docsGenerated,
        officiallyIssued: docsIssued,
        completed: docsCompleted,
      },
      sectionD_queue: {
        completed: queueCompleted,
        cancelled: queueCancelled,
        expired: queueExpired,
        noResponseOffers: offersNoResponse,
        live: {
          standingVehicles,
          activeSlots: liveSlots,
          pendingOffers,
        },
      },
    };
  }

  private resolveScope(
    actor: AuthUser,
    query: DashboardOperationsQueryDto,
  ): { companyId?: string; ownerUserId?: string } {
    if (
      actor.role === Role.ADMIN ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.CONTROLLER ||
      actor.role === Role.LOGISTICS_OPERATOR
    ) {
      return { companyId: query.companyId };
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) {
        throw new ForbiddenException('Company scope required');
      }
      if (query.companyId && query.companyId !== actor.companyId) {
        throw new ForbiddenException('Cannot query another company');
      }
      return { companyId: actor.companyId };
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return { ownerUserId: actor.id };
    }
    throw new ForbiddenException('Role cannot access operations dashboard');
  }
}

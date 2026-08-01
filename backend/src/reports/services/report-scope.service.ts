import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../../access/resource-access.service';
import type { ReportKind } from '../types/metric-definitions';
import { REPORT_KINDS } from '../types/metric-definitions';
import type { ReportFiltersDto } from '../dto/report-filters.dto';

export type ReportScope = {
  companyId?: string;
  ownerUserId?: string;
  driverUserId?: string;
  /** Ops roles can optionally filter by company from query */
  unscoped: boolean;
};

@Injectable()
export class ReportScopeService {
  constructor(private readonly access: ResourceAccessService) {}

  catalogFor(actor: AuthUser): ReportKind[] {
    const all = [...REPORT_KINDS];
    switch (actor.role) {
      case Role.ADMIN:
      case Role.SUPERVISOR:
        return all;
      case Role.CONTROLLER:
        return [
          'executive',
          'cases',
          'permits',
          'documents',
          'exceptions',
          'timeline',
          'companies',
        ];
      case Role.LOGISTICS_OPERATOR:
        return [
          'executive',
          'cases',
          'queue',
          'fleet',
          'permits',
          'documents',
          'companies',
          'drivers',
          'exceptions',
          'timeline',
        ];
      case Role.TRANSPORT_COMPANY:
        return [
          'executive',
          'cases',
          'fleet',
          'permits',
          'documents',
          'companies',
          'drivers',
          'exceptions',
          'timeline',
        ];
      case Role.DRIVER:
        return ['drivers', 'permits', 'documents', 'timeline'];
      case Role.INDIVIDUAL_CARRIER:
        return [
          'executive',
          'cases',
          'queue',
          'fleet',
          'permits',
          'documents',
          'drivers',
          'exceptions',
          'timeline',
        ];
      default:
        return [];
    }
  }

  assertCanAccess(kind: ReportKind, actor: AuthUser) {
    if (!this.catalogFor(actor).includes(kind)) {
      throw new ForbiddenException(
        `Report '${kind}' is not available for your role`,
      );
    }
  }

  resolveScope(actor: AuthUser, query: ReportFiltersDto = {}): ReportScope {
    if (
      actor.role === Role.ADMIN ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.CONTROLLER ||
      actor.role === Role.LOGISTICS_OPERATOR
    ) {
      return {
        unscoped: true,
        companyId: query.companyId,
        ownerUserId: query.ownerUserId,
        driverUserId: query.driverUserId,
      };
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) {
        throw new ForbiddenException('Missing companyId');
      }
      return {
        unscoped: false,
        companyId: actor.companyId,
        driverUserId: query.driverUserId,
      };
    }
    if (actor.role === Role.INDIVIDUAL_CARRIER) {
      return {
        unscoped: false,
        ownerUserId: actor.id,
        driverUserId: actor.id,
      };
    }
    if (actor.role === Role.DRIVER) {
      return {
        unscoped: false,
        driverUserId: actor.id,
        companyId: actor.companyId ?? undefined,
      };
    }
    throw new ForbiddenException('Reports are not available for this role');
  }

  caseWhere(
    scope: ReportScope,
    extra: Prisma.TransportRequestWhereInput = {},
  ): Prisma.TransportRequestWhereInput {
    const base: Prisma.TransportRequestWhereInput = {
      deletedAt: null,
      ...extra,
    };
    if (scope.companyId) {
      return { ...base, companyId: scope.companyId };
    }
    if (scope.ownerUserId && !scope.unscoped) {
      return {
        ...base,
        OR: [
          { createdById: scope.ownerUserId },
          {
            slots: {
              some: {
                OR: [
                  { driverUserId: scope.ownerUserId },
                  { vehicle: { ownerUserId: scope.ownerUserId } },
                ],
              },
            },
          },
          { queueEntries: { some: { driverUserId: scope.ownerUserId } } },
        ],
      };
    }
    if (scope.driverUserId && !scope.unscoped && !scope.companyId) {
      return {
        ...base,
        slots: { some: { driverUserId: scope.driverUserId } },
      };
    }
    return base;
  }

  vehicleWhere(scope: ReportScope): Prisma.VehicleWhereInput {
    const base: Prisma.VehicleWhereInput = { deletedAt: null };
    if (scope.companyId) return { ...base, companyId: scope.companyId };
    if (scope.ownerUserId && !scope.unscoped) {
      return { ...base, ownerUserId: scope.ownerUserId };
    }
    return base;
  }

  /** Permit via transport request scope */
  permitWhere(scope: ReportScope): Prisma.PermitWhereInput {
    return { transportRequest: this.caseWhere(scope) };
  }

  documentWhere(scope: ReportScope): Prisma.TransportDocumentWhereInput {
    if (scope.companyId) return { companyId: scope.companyId };
    if (scope.ownerUserId && !scope.unscoped) {
      return {
        OR: [
          { vehicle: { ownerUserId: scope.ownerUserId } },
          { driverUserId: scope.ownerUserId },
          { transportRequest: { createdById: scope.ownerUserId } },
        ],
      };
    }
    if (scope.driverUserId && !scope.unscoped) {
      return { driverUserId: scope.driverUserId };
    }
    return {};
  }
}

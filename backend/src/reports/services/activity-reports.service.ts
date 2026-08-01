import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import { resolveReportDateRange } from '../utils/report-date.util';
import {
  resolvePaging,
  toPaginatedResult,
} from '../utils/report-pagination.util';

@Injectable()
export class ActivityReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async drivers(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('drivers', actor);
    const paging = resolvePaging(query);
    const range = resolveReportDateRange(query);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const userWhere = this.resolveDriverWhere(actor, query);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where: userWhere }),
      this.prisma.user.findMany({
        where: userWhere,
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          companyId: true,
          driverStatus: true,
          company: { select: { id: true, name: true } },
        },
        orderBy: { fullName: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    const ids = rows.map((r) => r.id);
    // Querying with an empty `in` array is a safe no-op — always issue the
    // groupBy calls to keep the result types stable.
    const [slotCounts, queueCounts, docCounts] = await Promise.all([
      this.prisma.requestVehicleSlot.groupBy({
        by: ['driverUserId'],
        where: { driverUserId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.queueEntry.groupBy({
        by: ['driverUserId'],
        where: { driverUserId: { in: ids }, createdAt: inRange },
        _count: { _all: true },
      }),
      this.prisma.transportDocument.groupBy({
        by: ['driverUserId'],
        where: { driverUserId: { in: ids }, createdAt: inRange },
        _count: { _all: true },
      }),
    ]);

    const slotMap = new Map(
      slotCounts.map((g) => [g.driverUserId, g._count._all]),
    );
    const queueMap = new Map(
      queueCounts.map((g) => [g.driverUserId, g._count._all]),
    );
    const docMap = new Map(
      docCounts
        .filter((g) => g.driverUserId)
        .map((g) => [g.driverUserId as string, g._count._all]),
    );

    const items = rows.map((r) => ({
      ...r,
      metrics: {
        slots: slotMap.get(r.id) ?? 0,
        queueEntries: queueMap.get(r.id) ?? 0,
        documents: docMap.get(r.id) ?? 0,
      },
    }));

    return toPaginatedResult(items, total, paging);
  }

  async timeline(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('timeline', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const paging = resolvePaging(query);
    const range = resolveReportDateRange(query);
    const caseWhere = this.scope.caseWhere(resolvedScope);

    const where: Prisma.TransportCaseTimelineEventWhereInput = {
      transportRequest: caseWhere,
      createdAt: { gte: range.from, lt: range.toExclusive },
    };
    if (query.q?.trim()) {
      where.title = { contains: query.q.trim(), mode: 'insensitive' };
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.transportCaseTimelineEvent.count({ where }),
      this.prisma.transportCaseTimelineEvent.findMany({
        where,
        include: {
          transportRequest: {
            select: { id: true, caseNumber: true, requestNumber: true },
          },
          actorUser: { select: { id: true, fullName: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    const items = rows.map((r) => ({
      time: r.createdAt,
      eventType: r.eventType,
      title: r.title,
      transportRequestId: r.transportRequestId,
      actor: r.actorUser
        ? {
            id: r.actorUser.id,
            fullName: r.actorUser.fullName,
            role: r.actorUser.role,
          }
        : null,
      metadata: r.metadata,
    }));

    return toPaginatedResult(items, total, paging);
  }

  private resolveDriverWhere(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Prisma.UserWhereInput {
    if (actor.role === Role.DRIVER || actor.role === Role.INDIVIDUAL_CARRIER) {
      return { id: actor.id };
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new ForbiddenException('Missing companyId');
      return { role: Role.DRIVER, companyId: actor.companyId, deletedAt: null };
    }
    // ADMIN / SUPERVISOR / LOGISTICS_OPERATOR — broad visibility, optionally filtered.
    const where: Prisma.UserWhereInput = { role: Role.DRIVER, deletedAt: null };
    if (query.companyId) where.companyId = query.companyId;
    if (query.driverUserId) where.id = query.driverUserId;
    return where;
  }
}

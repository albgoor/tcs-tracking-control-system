import { Injectable } from '@nestjs/common';
import { PermitStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import { resolveReportDateRange } from '../utils/report-date.util';
import {
  resolvePaging,
  toPaginatedResult,
} from '../utils/report-pagination.util';

const NON_EXPIRING_STATUSES: PermitStatus[] = [
  PermitStatus.REVOKED,
  PermitStatus.CANCELLED,
  PermitStatus.EXPIRED,
];
const EXPIRING_SOON_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class PermitReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('permits', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const permitWhere = this.scope.permitWhere(resolvedScope);
    const inRange = { gte: range.from, lt: range.toExclusive };
    const now = new Date();

    const [issuedCount, revokedCount, expiringSoonCount, statusGroups] =
      await Promise.all([
        this.prisma.permit.count({
          where: { ...permitWhere, issuedAt: inRange },
        }),
        this.prisma.permit.count({
          where: { ...permitWhere, revokedAt: inRange },
        }),
        this.prisma.permit.count({
          where: {
            ...permitWhere,
            status: { notIn: NON_EXPIRING_STATUSES },
            expiryDate: {
              gte: now,
              lte: new Date(now.getTime() + EXPIRING_SOON_WINDOW_MS),
            },
          },
        }),
        this.prisma.permit.groupBy({
          by: ['status'],
          where: permitWhere,
          _count: { _all: true },
        }),
      ]);

    return {
      range: {
        from: range.from.toISOString(),
        toExclusive: range.toExclusive.toISOString(),
        preset: range.preset,
        timezone: range.timezone,
      },
      issued: issuedCount,
      revoked: revokedCount,
      expiringSoon: expiringSoonCount,
      expiringSoonWindowDays: 7,
      byStatus: statusGroups.map((g) => ({
        status: g.status,
        count: g._count._all,
      })),
    };
  }

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('permits', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const paging = resolvePaging(query);

    const where: Prisma.PermitWhereInput = {
      ...this.scope.permitWhere(resolvedScope),
      createdAt: { gte: range.from, lt: range.toExclusive },
    };
    if (query.status) where.status = query.status as PermitStatus;
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { permitNumber: { contains: q, mode: 'insensitive' } },
        {
          transportRequest: {
            OR: [
              { caseNumber: { contains: q, mode: 'insensitive' } },
              { requestNumber: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.permit.count({ where }),
      this.prisma.permit.findMany({
        where,
        include: {
          transportRequest: {
            select: {
              id: true,
              caseNumber: true,
              requestNumber: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    return toPaginatedResult(rows, total, paging);
  }
}

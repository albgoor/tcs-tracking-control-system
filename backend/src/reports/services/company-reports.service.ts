import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
export class CompanyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('companies', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const paging = resolvePaging(query);
    const range = resolveReportDateRange(query);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const where: Prisma.CompanyWhereInput = { deletedAt: null };
    // TRANSPORT_COMPANY is always forced to its own company, regardless of filters.
    if (resolvedScope.companyId) {
      where.id = resolvedScope.companyId;
    } else if (query.companyId) {
      where.id = query.companyId;
    }
    if (query.q?.trim()) {
      where.name = { contains: query.q.trim(), mode: 'insensitive' };
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        include: {
          _count: {
            select: { vehicles: true, users: true, transportRequests: true },
          },
        },
        orderBy: { name: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    const items = await Promise.all(
      rows.map(async (c) => {
        const [casesInRange, permitsIssued, documentsIssued] =
          await Promise.all([
            this.prisma.transportRequest.count({
              where: { companyId: c.id, deletedAt: null, createdAt: inRange },
            }),
            this.prisma.permit.count({
              where: {
                transportRequest: { companyId: c.id },
                issuedAt: inRange,
              },
            }),
            this.prisma.transportDocument.count({
              where: { companyId: c.id, officiallyIssuedAt: inRange },
            }),
          ]);
        return {
          ...c,
          metrics: {
            totalVehicles: c._count.vehicles,
            totalUsers: c._count.users,
            totalCases: c._count.transportRequests,
            casesInRange,
            permitsIssued,
            documentsIssued,
          },
        };
      }),
    );

    return toPaginatedResult(items, total, paging);
  }
}

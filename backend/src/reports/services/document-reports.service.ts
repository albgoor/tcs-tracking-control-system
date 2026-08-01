import { Injectable } from '@nestjs/common';
import {
  DocumentPrintType,
  Prisma,
  TransportDocumentStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import { resolveReportDateRange } from '../utils/report-date.util';
import {
  resolvePaging,
  toPaginatedResult,
} from '../utils/report-pagination.util';

/** Reprints = any print pass beyond the original. */
const REPRINT_TYPES: DocumentPrintType[] = [
  DocumentPrintType.DUPLICATE,
  DocumentPrintType.REPLACEMENT,
];

@Injectable()
export class DocumentReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('documents', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const documentWhere = this.scope.documentWhere(resolvedScope);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const [issuedCount, printedCount, reprintCount, statusGroups] =
      await Promise.all([
        this.prisma.transportDocument.count({
          where: { ...documentWhere, officiallyIssuedAt: inRange },
        }),
        this.prisma.transportDocument.count({
          where: { ...documentWhere, printedAt: inRange },
        }),
        this.prisma.transportDocumentPrintLog.count({
          where: {
            printType: { in: REPRINT_TYPES },
            printedAt: inRange,
            document: documentWhere,
          },
        }),
        this.prisma.transportDocument.groupBy({
          by: ['status'],
          where: documentWhere,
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
      printed: printedCount,
      reprints: reprintCount,
      byStatus: statusGroups.map((g) => ({
        status: g.status,
        count: g._count._all,
      })),
    };
  }

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('documents', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const paging = resolvePaging(query);

    const where: Prisma.TransportDocumentWhereInput = {
      ...this.scope.documentWhere(resolvedScope),
      createdAt: { gte: range.from, lt: range.toExclusive },
    };
    if (query.status) where.status = query.status as TransportDocumentStatus;
    if (query.vehicleId) where.vehicleId = query.vehicleId;
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { documentNumber: { contains: q, mode: 'insensitive' } },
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
      this.prisma.transportDocument.count({ where }),
      this.prisma.transportDocument.findMany({
        where,
        include: {
          transportRequest: {
            select: { id: true, caseNumber: true, requestNumber: true },
          },
          vehicle: {
            select: { id: true, plateNumber: true, vehicleType: true },
          },
          company: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    return toPaginatedResult(rows, total, paging);
  }
}

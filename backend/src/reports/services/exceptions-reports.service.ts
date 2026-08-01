import { Injectable } from '@nestjs/common';
import {
  PermitStatus,
  QueueEntryStatus,
  QueueOfferStatus,
  TransportDocumentStatus,
  TransportRequestStatus,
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

export type ExceptionRow = {
  type: string;
  date: Date;
  transportRequestId: string | null;
  caseNumber: string | null;
  reference: string;
  reason: string | null;
  status: string;
};

type Bucket = { count: number; rows: ExceptionRow[] };

@Injectable()
export class ExceptionsReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('exceptions', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const paging = resolvePaging(query);
    const inRange = { gte: range.from, lt: range.toExclusive };
    // Top-N per source is sufficient: any row in the global top-N-by-date must
    // rank within the top N of its own source too.
    const topN = Math.min(2000, paging.skip + paging.take);

    const caseWhere = this.scope.caseWhere(resolvedScope);
    const permitWhere = this.scope.permitWhere(resolvedScope);
    const documentWhere = this.scope.documentWhere(resolvedScope);

    const buckets = await Promise.all([
      this.cancelledCases(caseWhere, inRange, topN),
      this.queueEntries(
        caseWhere,
        QueueEntryStatus.CANCELLED,
        'cancelledAt',
        'QUEUE_CANCELLED',
        inRange,
        topN,
      ),
      this.queueEntries(
        caseWhere,
        QueueEntryStatus.EXPIRED,
        'expiredAt',
        'QUEUE_EXPIRED',
        inRange,
        topN,
      ),
      this.queueOffers(
        caseWhere,
        QueueOfferStatus.EXPIRED,
        'OFFER_EXPIRED',
        inRange,
        topN,
      ),
      this.queueOffers(
        caseWhere,
        QueueOfferStatus.SKIPPED,
        'OFFER_SKIPPED',
        inRange,
        topN,
      ),
      this.queueOffers(
        caseWhere,
        QueueOfferStatus.DECLINED,
        'OFFER_DECLINED',
        inRange,
        topN,
      ),
      this.permits(
        permitWhere,
        PermitStatus.REVOKED,
        'revokedAt',
        'PERMIT_REVOKED',
        inRange,
        topN,
      ),
      this.permits(
        permitWhere,
        PermitStatus.CANCELLED,
        'cancelledAt',
        'PERMIT_CANCELLED',
        inRange,
        topN,
      ),
      this.documents(
        documentWhere,
        TransportDocumentStatus.CANCELLED,
        'cancelledAt',
        'DOCUMENT_CANCELLED',
        inRange,
        topN,
      ),
      this.documents(
        documentWhere,
        TransportDocumentStatus.VOID,
        'voidedAt',
        'DOCUMENT_VOIDED',
        inRange,
        topN,
      ),
      this.vehicleQueueCancellations(caseWhere, inRange, topN),
    ]);

    const total = buckets.reduce((sum, b) => sum + b.count, 0);
    const merged = buckets
      .flatMap((b) => b.rows)
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(paging.skip, paging.skip + paging.take);

    return toPaginatedResult(merged, total, paging);
  }

  private async cancelledCases(
    caseWhere: ReturnType<ReportScopeService['caseWhere']>,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = {
      ...caseWhere,
      status: TransportRequestStatus.CANCELLED,
      updatedAt: inRange,
    };
    const [count, rows] = await Promise.all([
      this.prisma.transportRequest.count({ where }),
      this.prisma.transportRequest.findMany({
        where,
        select: {
          id: true,
          caseNumber: true,
          requestNumber: true,
          updatedAt: true,
          status: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type: 'CASE_CANCELLED',
        date: r.updatedAt,
        transportRequestId: r.id,
        caseNumber: r.caseNumber,
        reference: r.requestNumber,
        reason: null,
        status: r.status,
      })),
    };
  }

  private async queueEntries(
    caseWhere: ReturnType<ReportScopeService['caseWhere']>,
    status: QueueEntryStatus,
    dateField: 'cancelledAt' | 'expiredAt',
    type: string,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = { status, [dateField]: inRange, transportRequest: caseWhere };
    const [count, rows] = await Promise.all([
      this.prisma.queueEntry.count({ where }),
      this.prisma.queueEntry.findMany({
        where,
        select: {
          id: true,
          transportRequestId: true,
          cancelledAt: true,
          expiredAt: true,
          status: true,
          transportRequest: {
            select: { caseNumber: true, requestNumber: true },
          },
        },
        orderBy: { [dateField]: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type,
        date: (dateField === 'cancelledAt'
          ? r.cancelledAt
          : r.expiredAt) as Date,
        transportRequestId: r.transportRequestId,
        caseNumber: r.transportRequest?.caseNumber ?? null,
        reference: r.transportRequest?.requestNumber ?? r.id,
        reason: null,
        status: r.status,
      })),
    };
  }

  private async queueOffers(
    caseWhere: ReturnType<ReportScopeService['caseWhere']>,
    status: QueueOfferStatus,
    type: string,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = { status, createdAt: inRange, transportRequest: caseWhere };
    const [count, rows] = await Promise.all([
      this.prisma.queueOffer.count({ where }),
      this.prisma.queueOffer.findMany({
        where,
        select: {
          id: true,
          transportRequestId: true,
          createdAt: true,
          status: true,
          transportRequest: {
            select: { caseNumber: true, requestNumber: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type,
        date: r.createdAt,
        transportRequestId: r.transportRequestId,
        caseNumber: r.transportRequest?.caseNumber ?? null,
        reference: r.transportRequest?.requestNumber ?? r.id,
        reason: null,
        status: r.status,
      })),
    };
  }

  private async permits(
    permitWhere: ReturnType<ReportScopeService['permitWhere']>,
    status: PermitStatus,
    dateField: 'revokedAt' | 'cancelledAt',
    type: string,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = { ...permitWhere, status, [dateField]: inRange };
    const [count, rows] = await Promise.all([
      this.prisma.permit.count({ where }),
      this.prisma.permit.findMany({
        where,
        select: {
          id: true,
          permitNumber: true,
          transportRequestId: true,
          revokedAt: true,
          cancelledAt: true,
          revokeReason: true,
          status: true,
          transportRequest: { select: { caseNumber: true } },
        },
        orderBy: { [dateField]: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type,
        date: (dateField === 'revokedAt' ? r.revokedAt : r.cancelledAt) as Date,
        transportRequestId: r.transportRequestId,
        caseNumber: r.transportRequest?.caseNumber ?? null,
        reference: r.permitNumber,
        reason: r.revokeReason,
        status: r.status,
      })),
    };
  }

  private async documents(
    documentWhere: ReturnType<ReportScopeService['documentWhere']>,
    status: TransportDocumentStatus,
    dateField: 'cancelledAt' | 'voidedAt',
    type: string,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = { ...documentWhere, status, [dateField]: inRange };
    const [count, rows] = await Promise.all([
      this.prisma.transportDocument.count({ where }),
      this.prisma.transportDocument.findMany({
        where,
        select: {
          id: true,
          documentNumber: true,
          transportRequestId: true,
          cancelledAt: true,
          voidedAt: true,
          cancellationReason: true,
          voidReason: true,
          status: true,
          transportRequest: { select: { caseNumber: true } },
        },
        orderBy: { [dateField]: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type,
        date: (dateField === 'cancelledAt'
          ? r.cancelledAt
          : r.voidedAt) as Date,
        transportRequestId: r.transportRequestId,
        caseNumber: r.transportRequest?.caseNumber ?? null,
        reference: r.documentNumber,
        reason:
          dateField === 'cancelledAt' ? r.cancellationReason : r.voidReason,
        status: r.status,
      })),
    };
  }

  private async vehicleQueueCancellations(
    caseWhere: ReturnType<ReportScopeService['caseWhere']>,
    inRange: { gte: Date; lt: Date },
    topN: number,
  ): Promise<Bucket> {
    const where = { cancelledAt: inRange, transportRequest: caseWhere };
    const [count, rows] = await Promise.all([
      this.prisma.vehicleQueueCancellation.count({ where }),
      this.prisma.vehicleQueueCancellation.findMany({
        where,
        select: {
          id: true,
          transportRequestId: true,
          cancelledAt: true,
          transportRequest: {
            select: { caseNumber: true, requestNumber: true },
          },
        },
        orderBy: { cancelledAt: 'desc' },
        take: topN,
      }),
    ]);
    return {
      count,
      rows: rows.map((r) => ({
        type: 'VEHICLE_QUEUE_CANCELLATION',
        date: r.cancelledAt,
        transportRequestId: r.transportRequestId,
        caseNumber: r.transportRequest?.caseNumber ?? null,
        reference: r.transportRequest?.requestNumber ?? r.id,
        reason: null,
        status: 'CANCELLED',
      })),
    };
  }
}

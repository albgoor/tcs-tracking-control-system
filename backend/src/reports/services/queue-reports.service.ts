import { Injectable } from '@nestjs/common';
import {
  Prisma,
  QueueEntryStatus,
  QueueOfferStatus,
  SlotStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import {
  average,
  median,
  resolveReportDateRange,
} from '../utils/report-date.util';
import {
  resolvePaging,
  toPaginatedResult,
} from '../utils/report-pagination.util';

/** Terminal QueueEntry statuses — never counted in live depth. */
export const TERMINAL_QUEUE_ENTRY_STATUSES: QueueEntryStatus[] = [
  QueueEntryStatus.COMPLETED,
  QueueEntryStatus.CANCELLED,
  QueueEntryStatus.EXPIRED,
];

@Injectable()
export class QueueReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('queue', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const caseWhere = this.scope.caseWhere(resolvedScope);
    const vehicleWhere = this.scope.vehicleWhere(resolvedScope);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const [
      standingVehicles,
      pendingOffers,
      readySlots,
      loadingSlots,
      waitingEntries,
      entriesCreated,
      cancelled,
      expired,
      offersCreated,
      skippedOffers,
      expiredOffers,
      declinedOffers,
      waitSamples,
    ] = await Promise.all([
      this.prisma.vehicle.count({
        where: { ...vehicleWhere, queuePositionAt: { not: null } },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: QueueOfferStatus.PENDING,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.requestVehicleSlot.count({
        where: {
          status: {
            in: [SlotStatus.FINAL_CONFIRMED, SlotStatus.DOCUMENT_ISSUED],
          },
          transportRequest: caseWhere,
        },
      }),
      this.prisma.requestVehicleSlot.count({
        where: {
          status: SlotStatus.READY_FOR_LOADING,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.WAITING,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueEntry.count({
        where: { transportRequest: caseWhere, createdAt: inRange },
      }),
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.CANCELLED,
          cancelledAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueEntry.count({
        where: {
          status: QueueEntryStatus.EXPIRED,
          expiredAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueOffer.count({
        where: { transportRequest: caseWhere, createdAt: inRange },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: QueueOfferStatus.SKIPPED,
          createdAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: QueueOfferStatus.EXPIRED,
          createdAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueOffer.count({
        where: {
          status: QueueOfferStatus.DECLINED,
          createdAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.queueEntry.findMany({
        where: {
          calledAt: { not: null },
          createdAt: inRange,
          transportRequest: caseWhere,
        },
        select: { createdAt: true, calledAt: true },
        take: 2000,
      }),
    ]);

    const waitSecondsSamples = waitSamples
      .filter((e) => e.calledAt)
      .map((e) =>
        Math.max(
          0,
          Math.round((e.calledAt!.getTime() - e.createdAt.getTime()) / 1000),
        ),
      );

    return {
      range: {
        from: range.from.toISOString(),
        toExclusive: range.toExclusive.toISOString(),
        preset: range.preset,
        timezone: range.timezone,
      },
      live: {
        standingVehicles,
        waitingEntries,
        pendingOffers,
        ready: readySlots,
        loading: loadingSlots,
        note: 'Excludes terminal QueueEntry statuses COMPLETED/CANCELLED/EXPIRED',
      },
      wait: {
        sampleCount: waitSecondsSamples.length,
        avgSeconds: average(waitSecondsSamples),
        medianSeconds: median(waitSecondsSamples),
      },
      outcomes: {
        entriesCreated,
        cancelled,
        expired,
        cancelRate: entriesCreated > 0 ? cancelled / entriesCreated : 0,
        expireRate: entriesCreated > 0 ? expired / entriesCreated : 0,
      },
      offers: {
        offersCreated,
        skipped: skippedOffers,
        expired: expiredOffers,
        declined: declinedOffers,
        skipRate: offersCreated > 0 ? skippedOffers / offersCreated : 0,
        expireRate: offersCreated > 0 ? expiredOffers / offersCreated : 0,
        declineRate: offersCreated > 0 ? declinedOffers / offersCreated : 0,
      },
    };
  }

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('queue', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const paging = resolvePaging(query);
    const caseWhere = this.scope.caseWhere(resolvedScope);
    const mode = query.queueMode ?? 'live';
    const inRange = { gte: range.from, lt: range.toExclusive };

    const where: Prisma.QueueEntryWhereInput =
      mode === 'archive'
        ? {
            transportRequest: caseWhere,
            status: { in: TERMINAL_QUEUE_ENTRY_STATUSES },
            OR: [
              { completedAt: inRange },
              { cancelledAt: inRange },
              { expiredAt: inRange },
            ],
          }
        : {
            transportRequest: caseWhere,
            status: { notIn: TERMINAL_QUEUE_ENTRY_STATUSES },
          };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.queueEntry.count({ where }),
      this.prisma.queueEntry.findMany({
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
          vehicle: {
            select: { id: true, plateNumber: true, vehicleType: true },
          },
          driverUser: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    return toPaginatedResult(rows, total, paging);
  }
}

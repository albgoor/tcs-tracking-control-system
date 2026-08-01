import { Injectable } from '@nestjs/common';
import { SlotStatus } from '@prisma/client';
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
export class FleetReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('fleet', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const vehicleWhere = this.scope.vehicleWhere(resolvedScope);
    const range = resolveReportDateRange(query);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const [
      total,
      byStatus,
      byType,
      standingVehicles,
      activeSlots,
      cancellationsInRange,
    ] = await Promise.all([
      this.prisma.vehicle.count({ where: vehicleWhere }),
      this.prisma.vehicle.groupBy({
        by: ['status'],
        where: vehicleWhere,
        _count: { _all: true },
      }),
      this.prisma.vehicle.groupBy({
        by: ['vehicleType'],
        where: vehicleWhere,
        _count: { _all: true },
      }),
      this.prisma.vehicle.count({
        where: { ...vehicleWhere, queuePositionAt: { not: null } },
      }),
      this.prisma.requestVehicleSlot.count({
        where: { status: { not: SlotStatus.CANCELLED }, vehicle: vehicleWhere },
      }),
      this.prisma.vehicleQueueCancellation.count({
        where: { cancelledAt: inRange, vehicle: vehicleWhere },
      }),
    ]);

    return {
      range: {
        from: range.from.toISOString(),
        toExclusive: range.toExclusive.toISOString(),
        preset: range.preset,
        timezone: range.timezone,
      },
      total,
      standingVehicles,
      activeSlots,
      cancellationsInRange,
      byStatus: byStatus.map((g) => ({
        status: g.status,
        count: g._count._all,
      })),
      byVehicleType: byType.map((g) => ({
        vehicleType: g.vehicleType,
        count: g._count._all,
      })),
    };
  }

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('fleet', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const paging = resolvePaging(query);
    const where = { ...this.scope.vehicleWhere(resolvedScope) };
    if (query.vehicleType) where.vehicleType = query.vehicleType as never;
    if (query.q?.trim()) {
      const q = query.q.trim();
      (where as Record<string, unknown>).OR = [
        { plateNumber: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.vehicle.count({ where }),
      this.prisma.vehicle.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          ownerUser: { select: { id: true, fullName: true } },
          _count: {
            select: {
              vehicleAllocations: true,
              queueEntries: true,
              queueCancellations: true,
              transportDocuments: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    const ids = rows.map((v) => v.id);
    const permitPairs = ids.length
      ? await this.prisma.transportDocument.findMany({
          where: { vehicleId: { in: ids } },
          select: { vehicleId: true, permitId: true },
          distinct: ['vehicleId', 'permitId'],
        })
      : [];
    const permitCountByVehicle = new Map<string, number>();
    for (const pair of permitPairs) {
      permitCountByVehicle.set(
        pair.vehicleId,
        (permitCountByVehicle.get(pair.vehicleId) ?? 0) + 1,
      );
    }

    const items = rows.map((v) => ({
      ...v,
      counts: {
        allocations: v._count.vehicleAllocations,
        queueEntries: v._count.queueEntries,
        cancellations: v._count.queueCancellations,
        permits: permitCountByVehicle.get(v.id) ?? 0,
      },
    }));

    return toPaginatedResult(items, total, paging);
  }
}

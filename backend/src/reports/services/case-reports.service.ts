import { Injectable } from '@nestjs/common';
import {
  CaseApprovalActionType,
  Prisma,
  TransportRequestStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import {
  resolveReportDateRange,
  type ResolvedDateRange,
} from '../utils/report-date.util';
import {
  resolvePaging,
  toPaginatedResult,
} from '../utils/report-pagination.util';

const SORTABLE_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'requestNumber',
  'caseNumber',
  'status',
  'priority',
]);

@Injectable()
export class CaseReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async list(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('cases', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const paging = resolvePaging(query);
    const where = this.scope.caseWhere(
      resolvedScope,
      this.buildFilters(query, range),
    );
    const sortBy = SORTABLE_FIELDS.has(query.sortBy ?? '')
      ? (query.sortBy as string)
      : 'createdAt';
    const sortDir = query.sortDir ?? 'desc';

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.transportRequest.count({ where }),
      this.prisma.transportRequest.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          cargoCategory: {
            select: { id: true, code: true, nameEn: true, nameAr: true },
          },
          permit: {
            select: {
              id: true,
              permitNumber: true,
              status: true,
              issuedAt: true,
            },
          },
          _count: { select: { slots: true, transportDocuments: true } },
        },
        orderBy: { [sortBy]: sortDir },
        skip: paging.skip,
        take: paging.take,
      }),
    ]);

    const approvalDates = await this.loadApprovalDates(rows.map((r) => r.id));

    const items = rows.map((r) => ({
      ...r,
      submittedAt: approvalDates.submitted.get(r.id) ?? null,
      approvedAt: approvalDates.approved.get(r.id) ?? null,
      rejectedAt: approvalDates.rejected.get(r.id) ?? null,
    }));

    return toPaginatedResult(items, total, paging);
  }

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('cases', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const baseWhere = this.scope.caseWhere(resolvedScope);
    const createdWhere = this.scope.caseWhere(
      resolvedScope,
      this.buildFilters(query, range),
    );

    const [
      total,
      statusGroups,
      cargoGroups,
      companyGroups,
      vehicleTypeGroups,
      approvals,
      rejections,
    ] = await Promise.all([
      this.prisma.transportRequest.count({ where: createdWhere }),
      this.prisma.transportRequest.groupBy({
        by: ['status'],
        where: createdWhere,
        _count: { _all: true },
      }),
      this.prisma.transportRequest.groupBy({
        by: ['cargoCategoryId'],
        where: createdWhere,
        _count: { _all: true },
      }),
      this.prisma.transportRequest.groupBy({
        by: ['companyId'],
        where: createdWhere,
        _count: { _all: true },
      }),
      this.prisma.transportRequest.groupBy({
        by: ['vehicleType'],
        where: createdWhere,
        _count: { _all: true },
      }),
      this.prisma.transportCaseApprovalAction.count({
        where: {
          action: CaseApprovalActionType.APPROVE,
          createdAt: { gte: range.from, lt: range.toExclusive },
          transportRequest: baseWhere,
        },
      }),
      this.prisma.transportCaseApprovalAction.count({
        where: {
          action: CaseApprovalActionType.REJECT,
          createdAt: { gte: range.from, lt: range.toExclusive },
          transportRequest: baseWhere,
        },
      }),
    ]);

    const cargoIds = cargoGroups.map((g) => g.cargoCategoryId).filter(Boolean);
    const companyIds = companyGroups
      .map((g) => g.companyId)
      .filter((id): id is string => !!id);

    const [cargoCats, companies] = await Promise.all([
      cargoIds.length
        ? this.prisma.cargoCategoryMaster.findMany({
            where: { id: { in: cargoIds } },
            select: { id: true, code: true, nameEn: true },
          })
        : Promise.resolve([]),
      companyIds.length
        ? this.prisma.company.findMany({
            where: { id: { in: companyIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);
    const cargoNameById = new Map(cargoCats.map((c) => [c.id, c.nameEn]));
    const companyNameById = new Map(companies.map((c) => [c.id, c.name]));

    const decided = approvals + rejections;
    const approvalRate = decided > 0 ? approvals / decided : 0;
    const rejectionRate = decided > 0 ? rejections / decided : 0;

    return {
      range: {
        from: range.from.toISOString(),
        toExclusive: range.toExclusive.toISOString(),
        preset: range.preset,
        timezone: range.timezone,
      },
      total,
      byStatus: statusGroups.map((g) => ({
        status: g.status,
        count: g._count._all,
      })),
      approvals,
      rejections,
      approvalRate,
      rejectionRate,
      byCargoCategory: cargoGroups.map((g) => ({
        cargoCategoryId: g.cargoCategoryId,
        name: cargoNameById.get(g.cargoCategoryId) ?? g.cargoCategoryId,
        count: g._count._all,
      })),
      byCompany: companyGroups.map((g) => ({
        companyId: g.companyId,
        name: g.companyId
          ? (companyNameById.get(g.companyId) ?? g.companyId)
          : 'Individual',
        count: g._count._all,
      })),
      byVehicleType: vehicleTypeGroups.map((g) => ({
        vehicleType: g.vehicleType,
        count: g._count._all,
      })),
    };
  }

  private buildFilters(
    query: ReportFiltersDto,
    range: ResolvedDateRange,
  ): Prisma.TransportRequestWhereInput {
    const filters: Prisma.TransportRequestWhereInput = {
      createdAt: { gte: range.from, lt: range.toExclusive },
    };
    if (query.status) filters.status = query.status as TransportRequestStatus;
    if (query.cargoCategoryId) filters.cargoCategoryId = query.cargoCategoryId;
    if (query.vehicleType)
      filters.vehicleType = query.vehicleType as VehicleType;
    if (query.applicantType === 'COMPANY') filters.companyId = { not: null };
    if (query.applicantType === 'INDIVIDUAL') filters.companyId = null;
    if (query.q?.trim()) {
      const q = query.q.trim();
      filters.OR = [
        { caseNumber: { contains: q, mode: 'insensitive' } },
        { requestNumber: { contains: q, mode: 'insensitive' } },
      ];
    }
    return filters;
  }

  private async loadApprovalDates(ids: string[]) {
    if (!ids.length) {
      return {
        submitted: new Map<string, Date>(),
        approved: new Map<string, Date>(),
        rejected: new Map<string, Date>(),
      };
    }
    const latestByAction = async (action: CaseApprovalActionType) =>
      this.prisma.transportCaseApprovalAction.findMany({
        where: { transportRequestId: { in: ids }, action },
        orderBy: [{ transportRequestId: 'asc' }, { createdAt: 'desc' }],
        distinct: ['transportRequestId'],
        select: { transportRequestId: true, createdAt: true },
      });

    const [submits, approves, rejects] = await Promise.all([
      latestByAction(CaseApprovalActionType.SUBMIT),
      latestByAction(CaseApprovalActionType.APPROVE),
      latestByAction(CaseApprovalActionType.REJECT),
    ]);

    return {
      submitted: new Map(
        submits.map((s) => [s.transportRequestId, s.createdAt]),
      ),
      approved: new Map(
        approves.map((s) => [s.transportRequestId, s.createdAt]),
      ),
      rejected: new Map(
        rejects.map((s) => [s.transportRequestId, s.createdAt]),
      ),
    };
  }
}

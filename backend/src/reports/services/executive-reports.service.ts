import { Injectable } from '@nestjs/common';
import { CaseApprovalActionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ReportScopeService } from './report-scope.service';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import {
  resolveReportDateRange,
  type ResolvedDateRange,
} from '../utils/report-date.util';

const CHART_SAMPLE_CAP = 5000;
const MAX_CHART_DAYS = 366;

@Injectable()
export class ExecutiveReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ReportScopeService,
  ) {}

  async summary(actor: AuthUser, query: ReportFiltersDto) {
    this.scope.assertCanAccess('executive', actor);
    const resolvedScope = this.scope.resolveScope(actor, query);
    const range = resolveReportDateRange(query);
    const inRange = { gte: range.from, lt: range.toExclusive };

    const caseWhere = this.scope.caseWhere(resolvedScope);
    const permitWhere = this.scope.permitWhere(resolvedScope);
    const documentWhere = this.scope.documentWhere(resolvedScope);
    const vehicleWhere = this.scope.vehicleWhere(resolvedScope);

    const [
      casesCreated,
      permitsIssued,
      docsGenerated,
      docsIssued,
      standingVehicles,
      approvals,
      rejections,
      casesCreatedSamples,
      permitsIssuedSamples,
      docsGeneratedSamples,
      casesByStatus,
      queueDepthByType,
      companyGroups,
    ] = await Promise.all([
      this.prisma.transportRequest.count({
        where: { ...caseWhere, createdAt: inRange },
      }),
      this.prisma.permit.count({
        where: { ...permitWhere, issuedAt: inRange },
      }),
      this.prisma.transportDocument.count({
        where: { ...documentWhere, generatedAt: inRange },
      }),
      this.prisma.transportDocument.count({
        where: { ...documentWhere, officiallyIssuedAt: inRange },
      }),
      this.prisma.vehicle.count({
        where: { ...vehicleWhere, queuePositionAt: { not: null } },
      }),
      this.prisma.transportCaseApprovalAction.count({
        where: {
          action: CaseApprovalActionType.APPROVE,
          createdAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.transportCaseApprovalAction.count({
        where: {
          action: CaseApprovalActionType.REJECT,
          createdAt: inRange,
          transportRequest: caseWhere,
        },
      }),
      this.prisma.transportRequest.findMany({
        where: { ...caseWhere, createdAt: inRange },
        select: { createdAt: true },
        take: CHART_SAMPLE_CAP,
      }),
      this.prisma.permit.findMany({
        where: { ...permitWhere, issuedAt: inRange },
        select: { issuedAt: true },
        take: CHART_SAMPLE_CAP,
      }),
      this.prisma.transportDocument.findMany({
        where: { ...documentWhere, generatedAt: inRange },
        select: { generatedAt: true },
        take: CHART_SAMPLE_CAP,
      }),
      this.prisma.transportRequest.groupBy({
        by: ['status'],
        where: { ...caseWhere, createdAt: inRange },
        _count: { _all: true },
      }),
      this.prisma.vehicle.groupBy({
        by: ['vehicleType'],
        where: { ...vehicleWhere, queuePositionAt: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.transportRequest.groupBy({
        by: ['companyId'],
        where: { ...caseWhere, createdAt: inRange, companyId: { not: null } },
        _count: { _all: true },
      }),
    ]);

    const topCompanyIds = [...companyGroups]
      .sort((a, b) => b._count._all - a._count._all)
      .slice(0, 10)
      .map((g) => g.companyId as string);
    const topCompanies = topCompanyIds.length
      ? await this.prisma.company.findMany({
          where: { id: { in: topCompanyIds } },
          select: { id: true, name: true },
        })
      : [];
    const companyNameById = new Map(topCompanies.map((c) => [c.id, c.name]));
    const countByCompanyId = new Map(
      companyGroups.map((g) => [g.companyId as string, g._count._all]),
    );

    const decided = approvals + rejections;

    return {
      range: {
        from: range.from.toISOString(),
        toExclusive: range.toExclusive.toISOString(),
        preset: range.preset,
        timezone: range.timezone,
      },
      kpis: {
        casesCreated,
        permitsIssued,
        documentsGenerated: docsGenerated,
        documentsIssued: docsIssued,
        standingVehicles,
        approvalRate: decided > 0 ? approvals / decided : 0,
        rejectionRate: decided > 0 ? rejections / decided : 0,
      },
      charts: {
        dailyCasesCreated: this.bucketDaily(
          casesCreatedSamples.map((r) => r.createdAt),
          range,
        ),
        dailyPermitsIssued: this.bucketDaily(
          permitsIssuedSamples.map((r) => r.issuedAt as Date).filter(Boolean),
          range,
        ),
        dailyDocumentsGenerated: this.bucketDaily(
          docsGeneratedSamples
            .map((r) => r.generatedAt as Date)
            .filter(Boolean),
          range,
        ),
        casesByStatus: casesByStatus.map((g) => ({
          status: g.status,
          count: g._count._all,
        })),
        queueDepthByVehicleType: queueDepthByType.map((g) => ({
          vehicleType: g.vehicleType,
          count: g._count._all,
        })),
        topCompanies: topCompanyIds.map((id) => ({
          companyId: id,
          name: companyNameById.get(id) ?? id,
          count: countByCompanyId.get(id) ?? 0,
        })),
      },
    };
  }

  /** Buckets sample dates into per-day counts across the resolved range (capped to avoid huge loops). */
  private bucketDaily(
    dates: Date[],
    range: ResolvedDateRange,
  ): { date: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const d of dates) {
      const key = d.toISOString().slice(0, 10);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const totalDays = Math.min(
      MAX_CHART_DAYS,
      Math.max(
        1,
        Math.ceil(
          (range.toExclusive.getTime() - range.from.getTime()) / 86_400_000,
        ),
      ),
    );
    const days: { date: string; count: number }[] = [];
    for (let i = 0; i < totalDays; i++) {
      const cursor = new Date(range.from.getTime() + i * 86_400_000);
      const key = cursor.toISOString().slice(0, 10);
      days.push({ date: key, count: counts.get(key) ?? 0 });
    }
    return days;
  }
}

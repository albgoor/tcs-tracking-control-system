import { Injectable } from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import type { ReportFiltersDto } from './dto/report-filters.dto';
import { ReportScopeService } from './services/report-scope.service';
import { CaseReportsService } from './services/case-reports.service';
import { QueueReportsService } from './services/queue-reports.service';
import { PermitReportsService } from './services/permit-reports.service';
import { DocumentReportsService } from './services/document-reports.service';
import { FleetReportsService } from './services/fleet-reports.service';
import { CompanyReportsService } from './services/company-reports.service';
import { ActivityReportsService } from './services/activity-reports.service';
import { ExceptionsReportsService } from './services/exceptions-reports.service';
import { ExecutiveReportsService } from './services/executive-reports.service';
import { ReportExportService } from './services/report-export.service';
import type { ReportKind } from './types/metric-definitions';

/** Facade wiring the report catalog to each domain report service. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly scope: ReportScopeService,
    private readonly caseReports: CaseReportsService,
    private readonly queueReports: QueueReportsService,
    private readonly permitReports: PermitReportsService,
    private readonly documentReports: DocumentReportsService,
    private readonly fleetReports: FleetReportsService,
    private readonly companyReports: CompanyReportsService,
    private readonly activityReports: ActivityReportsService,
    private readonly exceptionsReports: ExceptionsReportsService,
    private readonly executiveReports: ExecutiveReportsService,
    private readonly exportService: ReportExportService,
  ) {}

  catalog(actor: AuthUser): { kinds: ReportKind[] } {
    return { kinds: this.scope.catalogFor(actor) };
  }

  executive(actor: AuthUser, query: ReportFiltersDto) {
    return this.executiveReports.summary(actor, query);
  }

  cases(actor: AuthUser, query: ReportFiltersDto) {
    return this.caseReports.list(actor, query);
  }

  casesSummary(actor: AuthUser, query: ReportFiltersDto) {
    return this.caseReports.summary(actor, query);
  }

  queue(actor: AuthUser, query: ReportFiltersDto) {
    return this.queueReports.list(actor, query);
  }

  queueSummary(actor: AuthUser, query: ReportFiltersDto) {
    return this.queueReports.summary(actor, query);
  }

  fleet(actor: AuthUser, query: ReportFiltersDto) {
    return this.fleetReports.list(actor, query);
  }

  fleetSummary(actor: AuthUser, query: ReportFiltersDto) {
    return this.fleetReports.summary(actor, query);
  }

  permits(actor: AuthUser, query: ReportFiltersDto) {
    return this.permitReports.list(actor, query);
  }

  permitsSummary(actor: AuthUser, query: ReportFiltersDto) {
    return this.permitReports.summary(actor, query);
  }

  documents(actor: AuthUser, query: ReportFiltersDto) {
    return this.documentReports.list(actor, query);
  }

  documentsSummary(actor: AuthUser, query: ReportFiltersDto) {
    return this.documentReports.summary(actor, query);
  }

  companies(actor: AuthUser, query: ReportFiltersDto) {
    return this.companyReports.list(actor, query);
  }

  drivers(actor: AuthUser, query: ReportFiltersDto) {
    return this.activityReports.drivers(actor, query);
  }

  timeline(actor: AuthUser, query: ReportFiltersDto) {
    return this.activityReports.timeline(actor, query);
  }

  exceptions(actor: AuthUser, query: ReportFiltersDto) {
    return this.exceptionsReports.list(actor, query);
  }

  exportCsv(kind: ReportKind, actor: AuthUser, query: ReportFiltersDto) {
    return this.exportService.exportCsv(kind, actor, query);
  }

  exportHtml(kind: ReportKind, actor: AuthUser, query: ReportFiltersDto) {
    return this.exportService.exportHtml(kind, actor, query);
  }
}

import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import type { ReportFiltersDto } from '../dto/report-filters.dto';
import type { ReportKind } from '../types/metric-definitions';
import {
  REPORT_EXPORT_MAX_ROWS,
  REPORT_TIMEZONE,
} from '../types/metric-definitions';
import { rowsToCsv } from '../utils/report-date.util';
import { ReportScopeService } from './report-scope.service';
import { CaseReportsService } from './case-reports.service';
import { QueueReportsService } from './queue-reports.service';
import { PermitReportsService } from './permit-reports.service';
import { DocumentReportsService } from './document-reports.service';
import { FleetReportsService } from './fleet-reports.service';
import { CompanyReportsService } from './company-reports.service';
import { ActivityReportsService } from './activity-reports.service';
import { ExceptionsReportsService } from './exceptions-reports.service';
import { ExecutiveReportsService } from './executive-reports.service';

type ExportCell = string | number;
type ExportTable = { headers: string[]; rows: ExportCell[][] };

const fmt = (d?: Date | string | null): string => {
  if (!d) return '';
  return d instanceof Date ? d.toISOString() : String(d);
};

@Injectable()
export class ReportExportService {
  constructor(
    private readonly scope: ReportScopeService,
    private readonly cases: CaseReportsService,
    private readonly queue: QueueReportsService,
    private readonly permits: PermitReportsService,
    private readonly documents: DocumentReportsService,
    private readonly fleet: FleetReportsService,
    private readonly companies: CompanyReportsService,
    private readonly activity: ActivityReportsService,
    private readonly exceptions: ExceptionsReportsService,
    private readonly executive: ExecutiveReportsService,
    private readonly audit: AuditService,
  ) {}

  async exportCsv(kind: ReportKind, actor: AuthUser, query: ReportFiltersDto) {
    const table = await this.buildTable(kind, actor, query);
    await this.recordAudit(kind, actor, query, table.rows.length);
    return rowsToCsv(table.headers, table.rows);
  }

  async exportHtml(kind: ReportKind, actor: AuthUser, query: ReportFiltersDto) {
    const table = await this.buildTable(kind, actor, query);
    await this.recordAudit(kind, actor, query, table.rows.length);
    return this.renderHtml(kind, actor, query, table);
  }

  private async buildTable(
    kind: ReportKind,
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    this.scope.assertCanAccess(kind, actor);
    switch (kind) {
      case 'cases':
        return this.casesTable(actor, query);
      case 'queue':
        return this.queueTable(actor, query);
      case 'permits':
        return this.permitsTable(actor, query);
      case 'documents':
        return this.documentsTable(actor, query);
      case 'fleet':
        return this.fleetTable(actor, query);
      case 'companies':
        return this.companiesTable(actor, query);
      case 'drivers':
        return this.driversTable(actor, query);
      case 'exceptions':
        return this.exceptionsTable(actor, query);
      case 'timeline':
        return this.timelineTable(actor, query);
      case 'executive':
        return this.executiveTable(actor, query);
      default:
        throw new BadRequestException(
          `Report '${String(kind)}' is not exportable`,
        );
    }
  }

  /**
   * Loads rows for export. If the caller requested a specific page, export just
   * that page window; otherwise attempt to export the first REPORT_EXPORT_MAX_ROWS
   * matching rows, and reject if the filtered set is larger than the cap.
   */
  private async fetchExportWindow<T>(
    query: ReportFiltersDto,
    listFn: (
      q: ReportFiltersDto,
    ) => Promise<{ items: T[]; meta: { total: number } }>,
  ): Promise<T[]> {
    if (query.page) {
      const result = await listFn(query);
      return result.items;
    }

    const pageSize = 200;
    const first = await listFn({ ...query, page: 1, pageSize });
    if (first.meta.total > REPORT_EXPORT_MAX_ROWS) {
      throw new BadRequestException(
        `Export would include ${first.meta.total} rows, exceeding the ${REPORT_EXPORT_MAX_ROWS} row cap. Narrow filters or export a specific page instead.`,
      );
    }

    let items = first.items;
    let page = 2;
    while (items.length < first.meta.total) {
      const next = await listFn({ ...query, page, pageSize });
      if (!next.items.length) break;
      items = items.concat(next.items);
      page++;
    }
    return items;
  }

  private async casesTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.cases.list(actor, q),
    );
    return {
      headers: [
        'Case Number',
        'Request Number',
        'Status',
        'Company',
        'Cargo Category',
        'Vehicle Type',
        'Created At',
        'Submitted At',
        'Approved At',
        'Rejected At',
      ],
      rows: items.map((c) => [
        c.caseNumber,
        c.requestNumber,
        c.status,
        c.company?.name ?? '',
        c.cargoCategory?.nameEn ?? '',
        c.vehicleType,
        fmt(c.createdAt),
        fmt(c.submittedAt),
        fmt(c.approvedAt),
        fmt(c.rejectedAt),
      ]),
    };
  }

  private async queueTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.queue.list(actor, q),
    );
    return {
      headers: [
        'Queue Number',
        'Status',
        'Case Number',
        'Vehicle Plate',
        'Driver',
        'Created At',
        'Called At',
        'Completed At',
        'Cancelled At',
        'Expired At',
      ],
      rows: items.map((e) => [
        e.queueNumber,
        e.status,
        e.transportRequest?.caseNumber ?? '',
        e.vehicle?.plateNumber ?? '',
        e.driverUser?.fullName ?? '',
        fmt(e.createdAt),
        fmt(e.calledAt),
        fmt(e.completedAt),
        fmt(e.cancelledAt),
        fmt(e.expiredAt),
      ]),
    };
  }

  private async permitsTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.permits.list(actor, q),
    );
    return {
      headers: [
        'Permit Number',
        'Status',
        'Case Number',
        'Issued At',
        'Expiry Date',
        'Revoked At',
      ],
      rows: items.map((p) => [
        p.permitNumber,
        p.status,
        p.transportRequest?.caseNumber ?? '',
        fmt(p.issuedAt),
        fmt(p.expiryDate),
        fmt(p.revokedAt),
      ]),
    };
  }

  private async documentsTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.documents.list(actor, q),
    );
    return {
      headers: [
        'Document Number',
        'Status',
        'Case Number',
        'Vehicle Plate',
        'Officially Issued At',
        'Printed At',
        'Print Count',
      ],
      rows: items.map((d) => [
        d.documentNumber,
        d.status,
        d.transportRequest?.caseNumber ?? '',
        d.vehicle?.plateNumber ?? '',
        fmt(d.officiallyIssuedAt),
        fmt(d.printedAt),
        d.printCount ?? 0,
      ]),
    };
  }

  private async fleetTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.fleet.list(actor, q),
    );
    return {
      headers: [
        'Plate Number',
        'Vehicle Type',
        'Status',
        'Company',
        'Owner',
        'Allocations',
        'Queue Entries',
        'Permits',
        'Cancellations',
      ],
      rows: items.map((v) => [
        v.plateNumber,
        v.vehicleType,
        v.status,
        v.company?.name ?? '',
        v.ownerUser?.fullName ?? '',
        v.counts?.allocations ?? 0,
        v.counts?.queueEntries ?? 0,
        v.counts?.permits ?? 0,
        v.counts?.cancellations ?? 0,
      ]),
    };
  }

  private async companiesTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.companies.list(actor, q),
    );
    return {
      headers: [
        'Company Name',
        'Status',
        'Total Vehicles',
        'Total Cases',
        'Cases In Range',
        'Permits Issued',
        'Documents Issued',
      ],
      rows: items.map((c) => [
        c.name,
        c.status,
        c.metrics?.totalVehicles ?? 0,
        c.metrics?.totalCases ?? 0,
        c.metrics?.casesInRange ?? 0,
        c.metrics?.permitsIssued ?? 0,
        c.metrics?.documentsIssued ?? 0,
      ]),
    };
  }

  private async driversTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.activity.drivers(actor, q),
    );
    return {
      headers: [
        'Driver Name',
        'Email',
        'Company',
        'Slots',
        'Queue Entries',
        'Documents',
      ],
      rows: items.map((d) => [
        d.fullName,
        d.email,
        d.company?.name ?? '',
        d.metrics?.slots ?? 0,
        d.metrics?.queueEntries ?? 0,
        d.metrics?.documents ?? 0,
      ]),
    };
  }

  private async exceptionsTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.exceptions.list(actor, q),
    );
    return {
      headers: ['Type', 'Case Number', 'Reference', 'Status', 'Reason', 'Date'],
      rows: items.map((r) => [
        r.type,
        r.caseNumber ?? '',
        r.reference,
        r.status,
        r.reason ?? '',
        fmt(r.date),
      ]),
    };
  }

  private async timelineTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const items = await this.fetchExportWindow(query, (q) =>
      this.activity.timeline(actor, q),
    );
    return {
      headers: ['Time', 'Event Type', 'Title', 'Transport Request', 'Actor'],
      rows: items.map((t) => [
        fmt(t.time),
        t.eventType,
        t.title,
        t.transportRequestId,
        t.actor?.fullName ?? '',
      ]),
    };
  }

  private async executiveTable(
    actor: AuthUser,
    query: ReportFiltersDto,
  ): Promise<ExportTable> {
    const summary = await this.executive.summary(actor, query);
    const rows: ExportCell[][] = Object.entries(summary.kpis).map(
      ([key, value]) => [key, value],
    );
    return { headers: ['Metric', 'Value'], rows };
  }

  private renderHtml(
    kind: ReportKind,
    actor: AuthUser,
    query: ReportFiltersDto,
    table: ExportTable,
  ): string {
    const title = `${kind[0].toUpperCase()}${kind.slice(1)} Report`;
    const filtersEcho = Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `<code>${escapeHtml(k)}=${escapeHtml(String(v))}</code>`)
      .join(' ');

    const headRow = `<tr>${table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
    const bodyRows = table.rows
      .map(
        (row) =>
          `<tr>${row.map((cell) => `<td>${escapeHtml(cell == null ? '' : String(cell))}</td>`).join('')}</tr>`,
      )
      .join('\n');

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
  h1 { font-size: 18px; margin-bottom: 4px; }
  .meta { color: #555; font-size: 12px; margin-bottom: 16px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; }
  th { background: #f2f2f2; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">
    Exported by ${escapeHtml(actor.email)} &middot; Timezone: ${REPORT_TIMEZONE} &middot; Rows: ${table.rows.length}
    ${filtersEcho ? `<br/>Filters: ${filtersEcho}` : ''}
  </div>
  <table>
    <thead>${headRow}</thead>
    <tbody>${bodyRows}</tbody>
  </table>
</body>
</html>`;
  }

  private async recordAudit(
    kind: ReportKind,
    actor: AuthUser,
    query: ReportFiltersDto,
    rowCount: number,
  ) {
    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'ReportExport',
      userId: actor.id,
      metadata: {
        kind,
        filters: JSON.parse(JSON.stringify(query)) as Prisma.InputJsonValue,
        rowCount,
      },
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

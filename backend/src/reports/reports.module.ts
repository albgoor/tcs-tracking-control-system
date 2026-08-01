import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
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

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [ReportsController],
  providers: [
    ReportScopeService,
    CaseReportsService,
    QueueReportsService,
    PermitReportsService,
    DocumentReportsService,
    FleetReportsService,
    CompanyReportsService,
    ActivityReportsService,
    ExceptionsReportsService,
    ExecutiveReportsService,
    ReportExportService,
    ReportsService,
  ],
})
export class ReportsModule {}

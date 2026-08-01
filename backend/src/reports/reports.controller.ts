import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';
import { ReportFiltersDto } from './dto/report-filters.dto';
import { REPORT_KINDS, type ReportKind } from './types/metric-definitions';

/** All roles that can reach at least one report kind — per-kind access is enforced in services. */
const ALL_REPORT_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.CONTROLLER,
  Role.LOGISTICS_OPERATOR,
  Role.TRANSPORT_COMPANY,
  Role.DRIVER,
  Role.INDIVIDUAL_CARRIER,
] as const;

function parseKind(kind: string): ReportKind {
  if (!REPORT_KINDS.includes(kind as ReportKind)) {
    throw new BadRequestException(`Unknown report kind '${kind}'`);
  }
  return kind as ReportKind;
}

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('catalog')
  @Roles(...ALL_REPORT_ROLES)
  catalog(@CurrentUser() user: AuthUser) {
    return this.reports.catalog(user);
  }

  @Get('executive')
  @Roles(...ALL_REPORT_ROLES)
  executive(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.executive(user, query);
  }

  @Get('cases')
  @Roles(...ALL_REPORT_ROLES)
  cases(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.cases(user, query);
  }

  @Get('cases/summary')
  @Roles(...ALL_REPORT_ROLES)
  casesSummary(
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.casesSummary(user, query);
  }

  @Get('queue')
  @Roles(...ALL_REPORT_ROLES)
  queue(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.queue(user, query);
  }

  @Get('queue/summary')
  @Roles(...ALL_REPORT_ROLES)
  queueSummary(
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.queueSummary(user, query);
  }

  @Get('fleet')
  @Roles(...ALL_REPORT_ROLES)
  fleet(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.fleet(user, query);
  }

  @Get('fleet/summary')
  @Roles(...ALL_REPORT_ROLES)
  fleetSummary(
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.fleetSummary(user, query);
  }

  @Get('permits')
  @Roles(...ALL_REPORT_ROLES)
  permits(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.permits(user, query);
  }

  @Get('permits/summary')
  @Roles(...ALL_REPORT_ROLES)
  permitsSummary(
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.permitsSummary(user, query);
  }

  @Get('documents')
  @Roles(...ALL_REPORT_ROLES)
  documents(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.documents(user, query);
  }

  @Get('documents/summary')
  @Roles(...ALL_REPORT_ROLES)
  documentsSummary(
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.documentsSummary(user, query);
  }

  @Get('companies')
  @Roles(...ALL_REPORT_ROLES)
  companies(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.companies(user, query);
  }

  @Get('drivers')
  @Roles(...ALL_REPORT_ROLES)
  drivers(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.drivers(user, query);
  }

  @Get('exceptions')
  @Roles(...ALL_REPORT_ROLES)
  exceptions(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.exceptions(user, query);
  }

  @Get('timeline')
  @Roles(...ALL_REPORT_ROLES)
  timeline(@Query() query: ReportFiltersDto, @CurrentUser() user: AuthUser) {
    return this.reports.timeline(user, query);
  }

  @Get(':kind/export.csv')
  @Roles(...ALL_REPORT_ROLES)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Param('kind') kindParam: string,
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const kind = parseKind(kindParam);
    const csv = await this.reports.exportCsv(kind, user, query);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${kind}-report.csv"`,
    );
    res.send(csv);
  }

  @Get(':kind/export.html')
  @Roles(...ALL_REPORT_ROLES)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async exportHtml(
    @Param('kind') kindParam: string,
    @Query() query: ReportFiltersDto,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const kind = parseKind(kindParam);
    const html = await this.reports.exportHtml(kind, user, query);
    res.send(html);
  }
}

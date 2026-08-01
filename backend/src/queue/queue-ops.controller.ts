import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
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
import { QueueOpsQueryService } from './queue-ops-query.service';
import { QueueOpsAdminService } from './queue-ops-admin.service';
import { QueueTimelineService } from './queue-timeline.service';
import {
  AdjustPositionDto,
  CallNextDto,
  ForceMoveDto,
  QueueOpsArchiveQueryDto,
  QueueOpsBoardQueryDto,
  QueueOpsStatsQueryDto,
  SuspendNotesDto,
} from './dto/queue-ops.dto';
import { QUEUE_OPS_ROLES, QUEUE_OPS_VIEW_ROLES } from '../access/role-groups';

@ApiTags('Queue Operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('queue')
export class QueueOpsController {
  constructor(
    private readonly query: QueueOpsQueryService,
    private readonly admin: QueueOpsAdminService,
    private readonly timeline: QueueTimelineService,
  ) {}

  @Get('operations/board')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  board(@Query() query: QueueOpsBoardQueryDto, @CurrentUser() user: AuthUser) {
    return this.query.getLiveBoard(query, user);
  }

  @Get('operations/dashboard')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  dashboard(@CurrentUser() user: AuthUser) {
    return this.query.getDashboard(user);
  }

  @Get('operations/rows/:rowKey')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  rowDetail(@Param('rowKey') rowKey: string, @CurrentUser() user: AuthUser) {
    return this.query.getRowDetail(rowKey, user);
  }

  @Get('operations/rows/:rowKey/audit')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  rowAudit(@Param('rowKey') rowKey: string, @CurrentUser() user: AuthUser) {
    return this.query.getRowAudit(rowKey, user);
  }

  @Get('operations/statistics')
  @Roles(...QUEUE_OPS_ROLES)
  statistics(@Query() query: QueueOpsStatsQueryDto) {
    return this.query.getStatistics(query);
  }

  @Get('operations/monitoring')
  @Roles(...QUEUE_OPS_ROLES)
  monitoring() {
    return this.query.getMonitoring();
  }

  @Get('operations/archive')
  @Roles(...QUEUE_OPS_ROLES)
  archive(@Query() query: QueueOpsArchiveQueryDto) {
    return this.query.getArchive(query);
  }

  @Get('operations/archive/export.csv')
  @Roles(...QUEUE_OPS_ROLES)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async archiveExport(
    @Query() query: QueueOpsArchiveQueryDto,
    @Res() res: Response,
  ) {
    const csv = await this.query.exportArchiveCsv(query);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="queue-archive.csv"',
    );
    res.send(csv);
  }

  @Get('entries/:id/timeline')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  entryTimeline(@Param('id') id: string) {
    return this.timeline.listForQueueEntry(id);
  }

  @Get('slots/:id/timeline')
  @Roles(...QUEUE_OPS_VIEW_ROLES)
  slotTimeline(@Param('id') id: string) {
    return this.timeline.listForSlot(id);
  }

  @Post('operations/call-next')
  @Roles(...QUEUE_OPS_ROLES)
  callNext(@Body() dto: CallNextDto, @CurrentUser() user: AuthUser) {
    return this.admin.callNext(dto, user);
  }

  @Post('operations/entries/:id/cancel')
  @Roles(Role.ADMIN, Role.CONTROLLER, Role.SUPERVISOR)
  cancelEntry(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.admin.cancelEntry(id, user);
  }

  @Post('operations/force-move')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  forceMove(@Body() dto: ForceMoveDto, @CurrentUser() user: AuthUser) {
    return this.admin.forceMove(dto, user);
  }

  @Patch('operations/position')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  adjustPosition(
    @Body() dto: AdjustPositionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.adjustPosition(dto, user);
  }

  @Post('operations/requests/:id/suspend')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  suspend(
    @Param('id') id: string,
    @Body() dto: SuspendNotesDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.suspendRequest(id, dto, user);
  }

  @Post('operations/requests/:id/resume')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  resume(
    @Param('id') id: string,
    @Body() dto: SuspendNotesDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.resumeRequest(id, dto, user);
  }

  @Post('operations/entries/:id/reopen')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  reopen(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.admin.reopenEntry(id, user);
  }
}

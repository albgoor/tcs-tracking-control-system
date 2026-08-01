import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { TransportRequestsService } from './transport-requests.service';
import {
  CreateCaseAttachmentDto,
  CreateTransportRequestDto,
  RejectRequestDto,
  ReturnToDraftDto,
  TransportCaseFilterQueryDto,
  UpdateCaseAttachmentDto,
  UpdateTransportRequestDto,
} from './dto/transport-request.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import {
  AUTHORITY_ROLES,
  OPS_READER_ROLES,
} from '../access/role-groups';

@ApiTags('Transport Requests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('transport-requests')
export class TransportRequestsController {
  constructor(private readonly service: TransportRequestsService) {}

  @Get('dashboard/stats')
  @Roles(...OPS_READER_ROLES)
  stats() {
    return this.service.dashboardStats();
  }

  @Post()
  @Roles(Role.ADMIN, Role.TRANSPORT_COMPANY, Role.INDIVIDUAL_CARRIER)
  create(
    @Body() dto: CreateTransportRequestDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.create(dto, user);
  }

  @Get()
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
    Role.DRIVER,
    Role.INDIVIDUAL_CARRIER,
  )
  findAll(
    @Query() query: TransportCaseFilterQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(query, user);
  }

  @Get(':id/timeline')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
    Role.DRIVER,
    Role.INDIVIDUAL_CARRIER,
  )
  timeline(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.listTimeline(id, user);
  }

  @Get(':id/approval-history')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
  )
  approvalHistory(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.listApprovalHistory(id, user);
  }

  @Get(':id/attachments')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
  )
  attachments(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.listAttachments(id, user);
  }

  @Post(':id/attachments')
  @Roles(...AUTHORITY_ROLES, Role.TRANSPORT_COMPANY)
  addAttachment(
    @Param('id') id: string,
    @Body() dto: CreateCaseAttachmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.addAttachment(id, dto, user);
  }

  @Patch(':id/attachments/:attachmentId')
  @Roles(...AUTHORITY_ROLES, Role.TRANSPORT_COMPANY)
  updateAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: UpdateCaseAttachmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.updateAttachment(id, attachmentId, dto, user);
  }

  @Get(':id')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
    Role.DRIVER,
    Role.INDIVIDUAL_CARRIER,
  )
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.TRANSPORT_COMPANY, Role.INDIVIDUAL_CARRIER)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTransportRequestDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Post(':id/submit')
  @Roles(Role.ADMIN, Role.TRANSPORT_COMPANY, Role.INDIVIDUAL_CARRIER)
  submit(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.submit(id, user);
  }

  @Post(':id/start-review')
  @Roles(...AUTHORITY_ROLES)
  startReview(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.startReview(id, user);
  }

  @Post(':id/approve')
  @Roles(...AUTHORITY_ROLES)
  approve(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.approve(id, user);
  }

  @Post(':id/reject')
  @Roles(...AUTHORITY_ROLES)
  reject(
    @Param('id') id: string,
    @Body() dto: RejectRequestDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.reject(id, dto, user);
  }

  @Post(':id/return-to-draft')
  @Roles(...AUTHORITY_ROLES)
  returnToDraft(
    @Param('id') id: string,
    @Body() dto: ReturnToDraftDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.returnToDraft(id, dto, user);
  }

  @Post(':id/cancel')
  @Roles(Role.ADMIN, Role.CONTROLLER, Role.TRANSPORT_COMPANY, Role.SUPERVISOR)
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, user);
  }

  @Post(':id/force-complete')
  @Roles(Role.ADMIN, Role.CONTROLLER, Role.SUPERVISOR)
  forceComplete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.forceComplete(id, user);
  }
}

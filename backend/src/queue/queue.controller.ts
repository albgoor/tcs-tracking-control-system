import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { QueueService } from './queue.service';
import { QueueOfferService } from './queue-offer.service';
import {
  AssignCompanyVehicleDto,
  FinalConfirmDto,
  JoinQueueDto,
  OverrideAllocateDto,
  PreliminaryConfirmDto,
  ReadyForLoadingDto,
  VehicleQueueDto,
} from './dto/queue.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import {
  OPS_READER_ROLES,
  QUEUE_OPS_ROLES,
} from '../access/role-groups';

@ApiTags('Queue & Allocation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('queue')
export class QueueController {
  constructor(
    private readonly queueService: QueueService,
    private readonly offerService: QueueOfferService,
  ) {}

  @Get('available-permits')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  availablePermits(@CurrentUser() user: AuthUser) {
    return this.queueService.listAvailablePermits(user);
  }

  @Get('depth')
  @Roles(...OPS_READER_ROLES)
  depth() {
    return this.queueService.getQueueDepthByType();
  }

  @Get('position/:vehicleId')
  @Roles(
    Role.INDIVIDUAL_CARRIER,
    ...OPS_READER_ROLES,
  )
  position(
    @Param('vehicleId') vehicleId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.getVehiclePosition(vehicleId, user);
  }

  @Post('enroll')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  enroll(@Body() dto: VehicleQueueDto, @CurrentUser() user: AuthUser) {
    return this.queueService.enrollVehicle(dto.vehicleId, user);
  }

  @Post('leave')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  leave(@Body() dto: VehicleQueueDto, @CurrentUser() user: AuthUser) {
    return this.queueService.leaveQueue(dto.vehicleId, user);
  }

  @Get('offers/mine')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  myOffers(@CurrentUser() user: AuthUser) {
    return this.offerService.listMyOffers(user);
  }

  @Post('offers/:id/accept')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  acceptOffer(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offerService.acceptOffer(id, user);
  }

  @Post('offers/:id/decline')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  declineOffer(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offerService.declineOffer(id, user);
  }

  @Post('offers/:id/skip')
  @Roles(...QUEUE_OPS_ROLES)
  skipOffer(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offerService.skipOffer(id, user);
  }

  @Get('board/:transportRequestId')
  @Roles(...OPS_READER_ROLES)
  board(
    @Param('transportRequestId') transportRequestId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.getBoard(transportRequestId, user);
  }

  @Get('cancellations/case/:transportRequestId')
  @Roles(...OPS_READER_ROLES, Role.TRANSPORT_COMPANY)
  caseCancellations(
    @Param('transportRequestId') transportRequestId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.listCaseCancellations(transportRequestId, user);
  }

  @Post('assign-company-vehicle')
  @Roles(...QUEUE_OPS_ROLES)
  assignCompany(
    @Body() dto: AssignCompanyVehicleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.assignCompanyVehicle(dto, user);
  }

  @Post('join')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  join(@Body() dto: JoinQueueDto, @CurrentUser() user: AuthUser) {
    return this.queueService.joinQueue(dto, user);
  }

  @Post('preliminary-confirm')
  @Roles(Role.INDIVIDUAL_CARRIER, Role.ADMIN)
  preliminary(
    @Body() dto: PreliminaryConfirmDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.preliminaryConfirm(dto, user);
  }

  @Post('cancel-preliminary/:queueEntryId')
  @Roles(Role.INDIVIDUAL_CARRIER, ...QUEUE_OPS_ROLES)
  cancelPreliminary(
    @Param('queueEntryId') queueEntryId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.cancelPreliminary(queueEntryId, user);
  }

  @Post('final-confirm')
  @Roles(...QUEUE_OPS_ROLES)
  finalConfirm(@Body() dto: FinalConfirmDto, @CurrentUser() user: AuthUser) {
    return this.queueService.finalConfirm(dto, user);
  }

  @Post('ready-for-loading')
  @Roles(...QUEUE_OPS_ROLES)
  readyForLoading(
    @Body() dto: ReadyForLoadingDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.markReadyForLoading(dto.slotId, user);
  }

  @Post('override')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  override(@Body() dto: OverrideAllocateDto, @CurrentUser() user: AuthUser) {
    return this.queueService.overrideAllocate(dto, user);
  }

  @Get('documents/:transportRequestId')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  documents(
    @Param('transportRequestId') transportRequestId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.listDocuments(transportRequestId, user);
  }

  @Get('document/:id')
  @Roles(
    ...OPS_READER_ROLES,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  document(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.queueService.getDocument(id, user);
  }

  @Post('document/regenerate/:slotId')
  @Roles(...QUEUE_OPS_ROLES)
  regenerate(@Param('slotId') slotId: string, @CurrentUser() user: AuthUser) {
    return this.queueService.regenerateDocument(slotId, user);
  }
}

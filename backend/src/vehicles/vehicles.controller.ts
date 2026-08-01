import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role, VehicleHistoryEventType } from '@prisma/client';
import { VehiclesService } from './vehicles.service';
import { QueueService } from '../queue/queue.service';
import {
  CreateVehicleDto,
  UpdateVehicleDto,
  VehicleFilterQueryDto,
} from './dto/vehicle.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { IsDateString, IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

class VehicleHistoryQueryDto {
  @ApiPropertyOptional({ enum: VehicleHistoryEventType })
  @IsOptional()
  @IsEnum(VehicleHistoryEventType)
  eventType?: VehicleHistoryEventType;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;
}

const VEHICLE_READ_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.CONTROLLER,
  Role.TRANSPORT_COMPANY,
  Role.INDIVIDUAL_CARRIER,
  Role.DRIVER,
] as const;

@ApiTags('Vehicles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('vehicles')
export class VehiclesController {
  constructor(
    private readonly vehiclesService: VehiclesService,
    private readonly queueService: QueueService,
  ) {}

  @Post()
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  create(@Body() dto: CreateVehicleDto, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.create(dto, user);
  }

  @Get()
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  findAll(
    @Query() query: VehicleFilterQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vehiclesService.findAll(query, user);
  }

  @Get('by-plate/:plateNumber/history')
  @Roles(...VEHICLE_READ_ROLES)
  historyByPlate(
    @Param('plateNumber') plateNumber: string,
    @Query() query: VehicleHistoryQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vehiclesService.getHistoryByPlate(plateNumber, user, query);
  }

  @Get(':id/history')
  @Roles(...VEHICLE_READ_ROLES)
  history(
    @Param('id') id: string,
    @Query() query: VehicleHistoryQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vehiclesService.getHistory(id, user, query);
  }

  @Get(':id/permits')
  @Roles(...VEHICLE_READ_ROLES)
  permits(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.getPermits(id, user);
  }

  @Get(':id/transport-documents')
  @Roles(...VEHICLE_READ_ROLES)
  documents(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.getTransportDocuments(id, user);
  }

  @Get(':id/queue-history')
  @Roles(...VEHICLE_READ_ROLES)
  queueHistory(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.getQueueHistory(id, user);
  }

  @Get(':id/allocations')
  @Roles(...VEHICLE_READ_ROLES)
  allocations(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.getAllocations(id, user);
  }

  @Get(':id/operational-summary')
  @Roles(...VEHICLE_READ_ROLES)
  operationalSummary(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.getOperationalSummary(id, user);
  }

  @Get(':id/queue-cancellations')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.INDIVIDUAL_CARRIER,
  )
  queueCancellations(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.queueService.listVehicleCancellations(id, user);
  }

  @Get(':id')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
    Role.DRIVER,
  )
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.findOne(id, user);
  }

  @Patch(':id')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  update(
    @Param('id') id: string,
    @Body() dto: UpdateVehicleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vehiclesService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.vehiclesService.remove(id, user);
  }
}

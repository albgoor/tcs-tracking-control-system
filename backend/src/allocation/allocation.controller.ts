import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AllocationService } from './allocation.service';
import {
  CancelAllocationDto,
  UpdateAllocationLineDto,
} from './dto/allocation.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  AuthUser,
} from '../common/decorators/current-user.decorator';
import {
  ALLOCATION_ROLES,
  OPS_READER_ROLES,
} from '../access/role-groups';

@ApiTags('Vehicle Allocation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AllocationController {
  constructor(private readonly allocationService: AllocationService) {}

  @Get('allocation/dashboard')
  @Roles(...OPS_READER_ROLES, Role.TRANSPORT_COMPANY)
  dashboard(@CurrentUser() user: AuthUser) {
    return this.allocationService.dashboard(user);
  }

  @Get('transport-requests/:id/allocation')
  @Roles(...OPS_READER_ROLES, Role.TRANSPORT_COMPANY)
  workspace(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.getWorkspace(id, user);
  }

  @Get('transport-requests/:id/allocation/recommendations')
  @Roles(...OPS_READER_ROLES, Role.TRANSPORT_COMPANY)
  recommendations(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.getRecommendations(id, user);
  }

  @Get('transport-requests/:id/allocation/history')
  @Roles(...OPS_READER_ROLES, Role.TRANSPORT_COMPANY)
  history(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.getHistory(id, user);
  }

  @Post('transport-requests/:id/allocation')
  @Roles(...ALLOCATION_ROLES)
  addLine(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.addLine(id, user);
  }

  @Post('transport-requests/:id/allocation/confirm')
  @Roles(...ALLOCATION_ROLES)
  confirmPlan(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.confirmPlan(id, user);
  }

  @Post('transport-requests/:id/allocation/cancel')
  @Roles(...ALLOCATION_ROLES)
  cancelPlan(
    @Param('id') id: string,
    @Body() dto: CancelAllocationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.cancelPlan(id, user, dto);
  }

  @Patch('vehicle-allocations/:id')
  @Roles(...ALLOCATION_ROLES)
  updateLine(
    @Param('id') id: string,
    @Body() dto: UpdateAllocationLineDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.updateLine(id, dto, user);
  }

  @Delete('vehicle-allocations/:id')
  @Roles(...ALLOCATION_ROLES)
  cancelLine(
    @Param('id') id: string,
    @Body() dto: CancelAllocationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.cancelLine(id, user, dto?.reason);
  }

  @Post('vehicle-allocations/:id/confirm')
  @Roles(...ALLOCATION_ROLES)
  confirmLine(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.allocationService.confirmLine(id, user);
  }
}

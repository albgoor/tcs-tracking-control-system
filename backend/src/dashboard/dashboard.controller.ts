import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { DashboardOperationsService } from './dashboard-operations.service';
import { DashboardOperationsQueryDto } from './dto/dashboard-operations.dto';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly operations: DashboardOperationsService) {}

  @Get('operations')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.LOGISTICS_OPERATOR,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  getOperations(
    @Query() query: DashboardOperationsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.operations.getOperations(query, user);
  }
}

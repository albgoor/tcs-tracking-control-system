import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CompanyWorkspaceService,
  DriverWorkspaceService,
  IndividualWorkspaceService,
} from './workspaces.service';

@ApiTags('Company workspace')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.TRANSPORT_COMPANY)
@Controller('companies/me')
export class CompanyWorkspaceController {
  constructor(private readonly workspace: CompanyWorkspaceService) {}

  @Get('workspace')
  getWorkspace(@CurrentUser() user: AuthUser) {
    return this.workspace.workspace(user);
  }

  @Get('drivers')
  getDrivers(@CurrentUser() user: AuthUser) {
    return this.workspace.drivers(user);
  }

  @Get('vehicles')
  getVehicles(@CurrentUser() user: AuthUser) {
    return this.workspace.vehicles(user);
  }

  @Get('cases')
  getCases(@CurrentUser() user: AuthUser) {
    return this.workspace.cases(user);
  }

  @Get('permits')
  getPermits(@CurrentUser() user: AuthUser) {
    return this.workspace.permits(user);
  }

  @Get('documents')
  getDocuments(@CurrentUser() user: AuthUser) {
    return this.workspace.documents(user);
  }

  @Get('history')
  getHistory(@CurrentUser() user: AuthUser) {
    return this.workspace.history(user);
  }
}

@ApiTags('Driver workspace')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DRIVER)
@Controller('drivers/me')
export class DriverWorkspaceController {
  constructor(private readonly workspace: DriverWorkspaceService) {}

  @Get('workspace')
  getWorkspace(@CurrentUser() user: AuthUser) {
    return this.workspace.workspace(user);
  }

  @Get('assignments')
  getAssignments(@CurrentUser() user: AuthUser) {
    return this.workspace.assignments(user);
  }

  @Get('permits')
  getPermits(@CurrentUser() user: AuthUser) {
    return this.workspace.permits(user);
  }

  @Get('documents')
  getDocuments(@CurrentUser() user: AuthUser) {
    return this.workspace.documents(user);
  }

  @Get('history')
  getHistory(@CurrentUser() user: AuthUser) {
    return this.workspace.history(user);
  }
}

@ApiTags('Individual carrier workspace')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.INDIVIDUAL_CARRIER)
@Controller('individual-carriers/me')
export class IndividualWorkspaceController {
  constructor(private readonly workspace: IndividualWorkspaceService) {}

  @Get('workspace')
  getWorkspace(@CurrentUser() user: AuthUser) {
    return this.workspace.workspace(user);
  }

  @Get('vehicles')
  getVehicles(@CurrentUser() user: AuthUser) {
    return this.workspace.vehicles(user);
  }

  @Get('cases')
  getCases(@CurrentUser() user: AuthUser) {
    return this.workspace.cases(user);
  }

  @Get('queue')
  getQueue(@CurrentUser() user: AuthUser) {
    return this.workspace.queue(user);
  }

  @Get('permits')
  getPermits(@CurrentUser() user: AuthUser) {
    return this.workspace.permits(user);
  }

  @Get('documents')
  getDocuments(@CurrentUser() user: AuthUser) {
    return this.workspace.documents(user);
  }

  @Get('history')
  getHistory(@CurrentUser() user: AuthUser) {
    return this.workspace.history(user);
  }
}

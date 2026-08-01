import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CargoCategoriesService } from './cargo-categories.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('Cargo Categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('cargo-categories')
export class CargoCategoriesController {
  constructor(private readonly service: CargoCategoriesService) {}

  @Get()
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  findAll(@Query('all') all?: string) {
    return this.service.findAll(all !== 'true');
  }

  @Get(':id')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Get(':id/recommendations')
  @Roles(
    Role.ADMIN,
    Role.SUPERVISOR,
    Role.CONTROLLER,
    Role.TRANSPORT_COMPANY,
    Role.INDIVIDUAL_CARRIER,
  )
  recommendations(@Param('id') id: string) {
    return this.service.recommendations(id);
  }
}

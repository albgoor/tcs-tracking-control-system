import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ObjectionsService } from './objections.service';
import {
  CreateObjectionDto,
  ResolveObjectionDto,
} from './dto/objection.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';

@ApiTags('Objections')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('objections')
export class ObjectionsController {
  constructor(private readonly objectionsService: ObjectionsService) {}

  @Post()
  @Roles(
    Role.ADMIN,
    Role.INDIVIDUAL_CARRIER,
    Role.DRIVER,
    Role.TRANSPORT_COMPANY,
    Role.CONTROLLER,
  )
  create(@Body() dto: CreateObjectionDto, @CurrentUser() user: AuthUser) {
    return this.objectionsService.create(dto, user);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CONTROLLER, Role.SUPERVISOR)
  findAll() {
    return this.objectionsService.findAll();
  }

  @Post(':id/resolve')
  @Roles(Role.ADMIN, Role.CONTROLLER, Role.SUPERVISOR)
  resolve(
    @Param('id') id: string,
    @Body() dto: ResolveObjectionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.objectionsService.resolve(id, dto, user);
  }
}

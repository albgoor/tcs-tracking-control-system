import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Body,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { PermitsService } from './permits.service';
import { ListPermitsQueryDto, RevokePermitDto } from './dto/permit.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { PERMIT_OPS_ROLES } from '../access/role-groups';

const READ_ROLES = [
  ...PERMIT_OPS_ROLES,
  Role.TRANSPORT_COMPANY,
  Role.DRIVER,
  Role.INDIVIDUAL_CARRIER,
] as const;

@ApiTags('Permits')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('permits')
export class PermitsController {
  constructor(private readonly permits: PermitsService) {}

  @Get()
  @Roles(...READ_ROLES)
  list(@Query() query: ListPermitsQueryDto, @CurrentUser() user: AuthUser) {
    return this.permits.list(query, user);
  }

  @Get('stats')
  @Roles(...PERMIT_OPS_ROLES)
  stats() {
    return this.permits.stats();
  }

  @Get('verify/:permitNumber')
  @Roles(...PERMIT_OPS_ROLES)
  verify(@Param('permitNumber') permitNumber: string) {
    return this.permits.verifyByNumber(permitNumber);
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.permits.findOne(id, user);
  }

  @Get(':id/validation')
  @Roles(...PERMIT_OPS_ROLES)
  validation(@Param('id') id: string) {
    return this.permits.getValidation(id);
  }

  @Post(':id/evaluate')
  @Roles(...PERMIT_OPS_ROLES)
  evaluate(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.permits.evaluate(id, user);
  }

  @Post(':id/revoke')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  revoke(
    @Param('id') id: string,
    @Body() dto: RevokePermitDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.permits.revoke(id, dto, user);
  }

  @Get(':id/qr')
  @Roles(...PERMIT_OPS_ROLES)
  qr(@Param('id') id: string) {
    return this.permits.getQr(id);
  }

  @Get(':id/print')
  @Roles(...PERMIT_OPS_ROLES)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async print(@Param('id') id: string, @Res() res: Response) {
    const html = await this.permits.getPrintHtml(id);
    res.send(html);
  }
}

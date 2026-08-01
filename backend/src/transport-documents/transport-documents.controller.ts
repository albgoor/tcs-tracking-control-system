import {
  Body,
  Controller,
  Get,
  Header,
  Param,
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
import { TransportDocumentsService } from './transport-documents.service';
import {
  CancelDocumentDto,
  ListDocumentsQueryDto,
  PrintDocumentDto,
  ReprintDocumentDto,
  VoidDocumentDto,
  VerifyDocumentDto,
} from './dto/document.dto';
import { DOCUMENT_OPS_ROLES } from '../access/role-groups';

const READ_ROLES = [
  ...DOCUMENT_OPS_ROLES,
  Role.CONTROLLER,
  Role.TRANSPORT_COMPANY,
  Role.DRIVER,
  Role.INDIVIDUAL_CARRIER,
] as const;

@ApiTags('Transport Documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('transport-documents')
export class TransportDocumentsController {
  constructor(private readonly documents: TransportDocumentsService) {}

  @Get()
  @Roles(...READ_ROLES)
  list(@Query() query: ListDocumentsQueryDto, @CurrentUser() user: AuthUser) {
    return this.documents.list(query, user);
  }

  @Get('stats')
  @Roles(...DOCUMENT_OPS_ROLES)
  stats() {
    return this.documents.stats();
  }

  @Get('verify/:documentNumber')
  @Roles(...DOCUMENT_OPS_ROLES)
  verifyByNumber(@Param('documentNumber') documentNumber: string) {
    return this.documents.verifyByNumber(documentNumber);
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.documents.findOne(id, user);
  }

  @Post(':id/promote')
  @Roles(...DOCUMENT_OPS_ROLES)
  promote(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.documents.promote(id, user);
  }

  @Post(':id/print')
  @Roles(...DOCUMENT_OPS_ROLES)
  print(
    @Param('id') id: string,
    @Body() dto: PrintDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.print(id, dto, user);
  }

  @Post(':id/reprint')
  @Roles(...DOCUMENT_OPS_ROLES)
  reprint(
    @Param('id') id: string,
    @Body() dto: ReprintDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.reprint(id, dto, user);
  }

  @Post(':id/issue')
  @Roles(...DOCUMENT_OPS_ROLES)
  issue(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.documents.issue(id, user);
  }

  @Post(':id/start-use')
  @Roles(...DOCUMENT_OPS_ROLES)
  startUse(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.documents.startUse(id, user);
  }

  @Post(':id/complete')
  @Roles(...DOCUMENT_OPS_ROLES)
  complete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.documents.complete(id, user);
  }

  @Post(':id/cancel')
  @Roles(...DOCUMENT_OPS_ROLES)
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.cancel(id, dto, user);
  }

  @Post(':id/void')
  @Roles(...DOCUMENT_OPS_ROLES)
  void(
    @Param('id') id: string,
    @Body() dto: VoidDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.void(id, dto, user);
  }

  @Post(':id/verify')
  @Roles(...DOCUMENT_OPS_ROLES)
  verify(
    @Param('id') id: string,
    @Body() dto: VerifyDocumentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.verify(id, dto, user);
  }

  @Get(':id/qr')
  @Roles(...READ_ROLES)
  qr(@Param('id') id: string) {
    return this.documents.getQr(id);
  }

  @Get(':id/print-html')
  @Roles(...READ_ROLES)
  @Header('Content-Type', 'text/html; charset=utf-8')
  async printHtml(@Param('id') id: string, @Res() res: Response) {
    const html = await this.documents.getPrintHtml(id);
    res.send(html);
  }

  @Get(':id/pdf')
  @Roles(...READ_ROLES)
  async pdf(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const buffer = await this.documents.getPdf(id, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="transport-document-${id}.pdf"`,
    );
    res.send(buffer);
  }
}

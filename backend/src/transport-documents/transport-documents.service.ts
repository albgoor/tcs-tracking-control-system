import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  DocumentPrintType,
  DocumentTimelineEventType,
  Prisma,
  Role,
  TransportDocumentStatus,
  VehicleHistoryEventType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { DocumentLifecycleService } from './document-lifecycle.service';
import { DocumentValidationService } from './document-validation.service';
import { DocumentQrService } from './document-qr.service';
import { DocumentPrintService } from './document-print.service';
import { DocumentPdfService } from './document-pdf.service';
import { DocumentTimelineService } from './document-timeline.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import { ResourceAccessService } from '../access/resource-access.service';
import {
  CancelDocumentDto,
  ListDocumentsQueryDto,
  PrintDocumentDto,
  ReprintDocumentDto,
  VoidDocumentDto,
  VerifyDocumentDto,
} from './dto/document.dto';

const OPS_STATUSES = Object.values(TransportDocumentStatus);

@Injectable()
export class TransportDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly lifecycle: DocumentLifecycleService,
    private readonly validation: DocumentValidationService,
    private readonly qr: DocumentQrService,
    private readonly printService: DocumentPrintService,
    private readonly pdf: DocumentPdfService,
    private readonly timeline: DocumentTimelineService,
    private readonly vehicleHistory: VehicleHistoryService,
    private readonly access: ResourceAccessService,
  ) {}

  async list(query: ListDocumentsQueryDto, actor: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const accessWhere: Prisma.TransportDocumentWhereInput = {};
    const where: Prisma.TransportDocumentWhereInput = { AND: [accessWhere] };

    if (query.status) where.status = query.status;
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (!actor.companyId) throw new BadRequestException('Company scope required');
      accessWhere.companyId = actor.companyId;
    } else if (actor.role === Role.DRIVER) {
      accessWhere.driverUserId = actor.id;
    } else if (actor.role === Role.INDIVIDUAL_CARRIER) {
      accessWhere.OR = [
        { vehicle: { ownerUserId: actor.id } },
        {
          transportRequest: {
            OR: [
              { createdById: actor.id },
              { slots: { some: { driverUserId: actor.id } } },
              { queueEntries: { some: { driverUserId: actor.id } } },
            ],
          },
        },
      ];
    } else if (query.companyId) {
      where.companyId = query.companyId;
    }
    if (query.from || query.to) {
      where.issuedAt = {};
      if (query.from) where.issuedAt.gte = new Date(query.from);
      if (query.to) where.issuedAt.lte = new Date(query.to);
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { documentNumber: { contains: q, mode: 'insensitive' } },
        { permit: { permitNumber: { contains: q, mode: 'insensitive' } } },
        {
          transportRequest: {
            OR: [
              { caseNumber: { contains: q, mode: 'insensitive' } },
              { requestNumber: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
        { vehicle: { plateNumber: { contains: q, mode: 'insensitive' } } },
        { trailer: { trailerNumber: { contains: q, mode: 'insensitive' } } },
        { driverName: { contains: q, mode: 'insensitive' } },
        { company: { name: { contains: q, mode: 'insensitive' } } },
        { origin: { contains: q, mode: 'insensitive' } },
        { destination: { contains: q, mode: 'insensitive' } },
      ];
    }

    const orderBy: Prisma.TransportDocumentOrderByWithRelationInput =
      query.sort === 'documentNumber'
        ? { documentNumber: 'asc' }
        : query.sort === 'status'
          ? { status: 'asc' }
          : { issuedAt: 'desc' };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.transportDocument.count({ where }),
      this.prisma.transportDocument.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          vehicle: { select: { id: true, plateNumber: true, vehicleType: true } },
          trailer: { select: { id: true, trailerNumber: true } },
          driverUser: { select: { id: true, fullName: true } },
          permit: { select: { id: true, permitNumber: true, status: true } },
          transportRequest: {
            select: {
              id: true,
              caseNumber: true,
              requestNumber: true,
              status: true,
            },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      meta: { total, page, limit, pages: Math.ceil(total / limit) || 1 },
    };
  }

  async stats() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    const [groups, generatedToday, printedToday, issuedToday, reprints] =
      await Promise.all([
        this.prisma.transportDocument.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        this.prisma.transportDocument.count({
          where: { generatedAt: { gte: start } },
        }),
        this.prisma.transportDocument.count({
          where: { printedAt: { gte: start } },
        }),
        this.prisma.transportDocument.count({
          where: { officiallyIssuedAt: { gte: start } },
        }),
        this.prisma.transportDocumentPrintLog.count({
          where: {
            printedAt: { gte: start },
            printType: {
              in: [DocumentPrintType.DUPLICATE, DocumentPrintType.REPLACEMENT],
            },
          },
        }),
      ]);

    const byStatus = Object.fromEntries(
      OPS_STATUSES.map((s) => [s, 0]),
    ) as Record<string, number>;
    for (const g of groups) byStatus[g.status] = g._count._all;

    const total = groups.reduce((sum, g) => sum + g._count._all, 0);
    const oldest = await this.prisma.transportDocument.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    const days = oldest
      ? Math.max(
          1,
          Math.ceil(
            (Date.now() - oldest.createdAt.getTime()) / (24 * 60 * 60_000),
          ),
        )
      : 1;

    const topCompanies = await this.prisma.transportDocument.groupBy({
      by: ['companyId'],
      where: { companyId: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { companyId: 'desc' } },
      take: 5,
    });
    const companyIds = topCompanies
      .map((c) => c.companyId)
      .filter(Boolean) as string[];
    const companies = companyIds.length
      ? await this.prisma.company.findMany({
          where: { id: { in: companyIds } },
          select: { id: true, name: true },
        })
      : [];
    const companyMap = Object.fromEntries(companies.map((c) => [c.id, c.name]));

    const topVehicles = await this.prisma.transportDocument.groupBy({
      by: ['vehicleId'],
      _count: { _all: true },
      orderBy: { _count: { vehicleId: 'desc' } },
      take: 5,
    });
    const vehicleIds = topVehicles.map((v) => v.vehicleId);
    const vehicles = vehicleIds.length
      ? await this.prisma.vehicle.findMany({
          where: { id: { in: vehicleIds } },
          select: { id: true, plateNumber: true },
        })
      : [];
    const vehicleMap = Object.fromEntries(
      vehicles.map((v) => [v.id, v.plateNumber]),
    );

    const recent = await this.prisma.transportDocument.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: {
        company: { select: { name: true } },
        vehicle: { select: { plateNumber: true } },
        permit: { select: { permitNumber: true } },
      },
    });

    return {
      byStatus,
      total,
      generatedToday,
      printedToday,
      issuedToday,
      cancelled: byStatus[TransportDocumentStatus.CANCELLED] ?? 0,
      expired: byStatus[TransportDocumentStatus.EXPIRED] ?? 0,
      reprintedToday: reprints,
      averagePerDay: Number((total / days).toFixed(2)),
      mostActiveCompanies: topCompanies.map((c) => ({
        companyId: c.companyId,
        name: c.companyId ? companyMap[c.companyId] : '—',
        count: c._count._all,
      })),
      mostActiveVehicles: topVehicles.map((v) => ({
        vehicleId: v.vehicleId,
        plateNumber: vehicleMap[v.vehicleId] ?? '—',
        count: v._count._all,
      })),
      recent,
    };
  }

  async findOne(id: string, actor: AuthUser) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
      include: {
        company: true,
        vehicle: true,
        trailer: true,
        driverUser: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            licenseNumber: true,
            status: true,
          },
        },
        cargoCategory: true,
        permit: true,
        transportRequest: {
          include: {
            company: true,
            cargoCategory: true,
          },
        },
        issuedBy: { select: { id: true, fullName: true, role: true } },
        lastPrintedBy: { select: { id: true, fullName: true } },
        printLogs: {
          orderBy: { printedAt: 'desc' },
          include: {
            printedBy: { select: { id: true, fullName: true } },
          },
        },
        timelineEvents: {
          orderBy: { createdAt: 'asc' },
          include: {
            actorUser: { select: { id: true, fullName: true, role: true } },
          },
        },
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    await this.access.assertCanViewDocument(id, actor);

    const audits = await this.prisma.auditLog.findMany({
      where: { entityType: 'TransportDocument', entityId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { id: true, fullName: true, role: true } },
      },
    });

    return {
      ...doc,
      official: this.validation.isOfficial(doc.status),
      auditHistory: audits,
    };
  }

  async promote(id: string, actor: AuthUser) {
    return this.lifecycle.promoteOne(id, actor.id);
  }

  async print(id: string, dto: PrintDocumentDto, actor: AuthUser) {
    const doc = await this.requireOfficial(id);
    const isFirst = doc.printCount === 0;
    const printType = DocumentPrintType.ORIGINAL;

    if (isFirst && doc.status === TransportDocumentStatus.GENERATED) {
      await this.lifecycle.transition(
        id,
        TransportDocumentStatus.PRINTED,
        actor.id,
      );
    } else if (doc.status === TransportDocumentStatus.GENERATED) {
      await this.lifecycle.transition(
        id,
        TransportDocumentStatus.PRINTED,
        actor.id,
      );
    }

    await this.recordPrint(id, printType, actor.id, undefined, dto.printerLabel);
    await this.notifications.notify(
      actor.id,
      'Document printed',
      `Printed ${doc.documentNumber}`,
      `/documents/${id}`,
    );
    return this.findOne(id, actor);
  }

  async reprint(id: string, dto: ReprintDocumentDto, actor: AuthUser) {
    await this.requireOfficial(id);
    if (dto.printType === DocumentPrintType.ORIGINAL) {
      throw new BadRequestException('Use /print for ORIGINAL prints');
    }
    await this.recordPrint(
      id,
      dto.printType,
      actor.id,
      dto.reason,
      dto.printerLabel,
    );
    return this.findOne(id, actor);
  }

  async issue(id: string, actor: AuthUser) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    if (doc.status === TransportDocumentStatus.GENERATED) {
      await this.lifecycle.transition(
        id,
        TransportDocumentStatus.PRINTED,
        actor.id,
      );
    }
    return this.lifecycle.transition(
      id,
      TransportDocumentStatus.ISSUED,
      actor.id,
    );
  }

  async startUse(id: string, actor: AuthUser) {
    return this.lifecycle.transition(
      id,
      TransportDocumentStatus.IN_USE,
      actor.id,
    );
  }

  async complete(id: string, actor: AuthUser) {
    return this.lifecycle.transition(
      id,
      TransportDocumentStatus.COMPLETED,
      actor.id,
    );
  }

  async cancel(id: string, dto: CancelDocumentDto, actor: AuthUser) {
    return this.lifecycle.transition(
      id,
      TransportDocumentStatus.CANCELLED,
      actor.id,
      { reason: dto.reason },
    );
  }

  async void(id: string, dto: VoidDocumentDto, actor: AuthUser) {
    return this.lifecycle.transition(id, TransportDocumentStatus.VOID, actor.id, {
      reason: dto.reason,
    });
  }

  async getQr(id: string) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    const official = this.validation.isOfficial(doc.status);
    if (!doc.qrCodeData) {
      return {
        available: false,
        official,
        status: doc.status,
        message: 'QR available after document is GENERATED',
      };
    }
    return {
      available: true,
      official,
      status: doc.status,
      documentNumber: doc.documentNumber,
      qrCodeData: doc.qrCodeData,
      verificationHash: doc.verificationHash,
      verify: this.qr.verify(doc.qrCodeData, doc.documentNumber),
    };
  }

  async getPrintHtml(id: string) {
    return this.printService.renderHtml(id);
  }

  async getPdf(id: string, actor: AuthUser) {
    await this.access.assertCanViewDocument(id, actor);
    await this.requireOfficial(id);
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportDocument',
      entityId: id,
      userId: actor.id,
      metadata: { action: 'PDF_DOWNLOAD' },
    });
    return this.pdf.renderPdf(id);
  }

  async verify(id: string, dto: VerifyDocumentDto, actor: AuthUser) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
      include: {
        company: true,
        vehicle: true,
        driverUser: true,
        permit: true,
        transportRequest: true,
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');

    const qrCodeData = dto.qrCodeData ?? doc.qrCodeData;
    if (!qrCodeData) {
      throw new BadRequestException('No QR data to verify');
    }
    const result = this.qr.verify(qrCodeData, doc.documentNumber);
    if (result.valid) {
      const verifiedAt = new Date();
      await this.prisma.transportDocument.update({
        where: { id },
        data: {
          verificationCount: { increment: 1 },
          lastVerifiedAt: verifiedAt,
        },
      });
      await this.vehicleHistory.recordEvent({
        vehicleId: doc.vehicleId,
        eventType: VehicleHistoryEventType.DOCUMENT_VERIFIED,
        eventTitle: 'Transport document verified',
        transportRequestId: doc.transportRequestId,
        permitId: doc.permitId,
        transportDocumentId: doc.id,
        actorUserId: actor.id,
        occurredAt: verifiedAt,
      });
    }

    await this.timeline.record({
      documentId: id,
      eventType: DocumentTimelineEventType.VERIFIED,
      title: result.valid ? 'Document verified' : 'Verification failed',
      body: result.valid ? undefined : String((result as { reason?: string }).reason),
      actorUserId: actor.id,
      metadata: result as object,
    });

    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'TransportDocument',
      entityId: id,
      userId: actor.id,
      metadata: { action: 'QR_VERIFIED', result },
    });

    return {
      documentNumber: doc.documentNumber,
      permitNumber: doc.permit.permitNumber,
      caseNumber:
        doc.transportRequest.caseNumber || doc.transportRequest.requestNumber,
      company: doc.company?.name,
      vehicle: doc.vehicle.plateNumber,
      driver: doc.driverName ?? doc.driverUser?.fullName,
      cargo: doc.cargoName,
      weightTons: doc.weightTons,
      origin: doc.origin,
      destination: doc.destination,
      status: doc.status,
      verification: result,
    };
  }

  async verifyByNumber(documentNumber: string) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { documentNumber },
      include: {
        company: true,
        vehicle: true,
        driverUser: true,
        permit: true,
        transportRequest: true,
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    const signature = doc.qrCodeData
      ? this.qr.verify(doc.qrCodeData, doc.documentNumber)
      : { valid: false, reason: 'NO_QR' as const };
    return {
      documentNumber: doc.documentNumber,
      status: doc.status,
      permitNumber: doc.permit.permitNumber,
      caseNumber:
        doc.transportRequest.caseNumber || doc.transportRequest.requestNumber,
      company: doc.company?.name,
      vehicle: doc.vehicle.plateNumber,
      driver: doc.driverName ?? doc.driverUser?.fullName,
      cargo: doc.cargoName,
      weight: doc.weightTons,
      origin: doc.origin,
      destination: doc.destination,
      signature,
    };
  }

  private async requireOfficial(id: string) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    if (!this.validation.isOfficial(doc.status)) {
      throw new BadRequestException(
        `Document status ${doc.status} is not official for print/PDF`,
      );
    }
    return doc;
  }

  private async recordPrint(
    documentId: string,
    printType: DocumentPrintType,
    actorUserId: string,
    reason?: string,
    printerLabel?: string,
  ) {
    await this.prisma.transportDocumentPrintLog.create({
      data: {
        documentId,
        printedById: actorUserId,
        printType,
        reason,
        printerLabel,
      },
    });
    await this.prisma.transportDocument.update({
      where: { id: documentId },
      data: {
        printCount: { increment: 1 },
        lastPrintedAt: new Date(),
        lastPrintedById: actorUserId,
      },
    });
    await this.timeline.record({
      documentId,
      eventType: DocumentTimelineEventType.PRINTED,
      title: `Print (${printType})`,
      body: reason,
      actorUserId,
      metadata: { printType, printerLabel },
    });
    await this.audit.log({
      action: AuditAction.CONFIRM,
      entityType: 'TransportDocument',
      entityId: documentId,
      userId: actorUserId,
      metadata: { action: 'PRINT', printType, reason, printerLabel },
    });
  }
}

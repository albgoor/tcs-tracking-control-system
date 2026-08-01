import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import {
  AuditAction,
  CaseTimelineEventType,
  PermitStatus,
  Prisma,
  VehicleHistoryEventType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { ListPermitsQueryDto, RevokePermitDto } from './dto/permit.dto';
import { PermitValidationService } from './permit-validation.service';
import { PermitQrService } from './permit-qr.service';
import { PermitPrintService } from './permit-print.service';
import { DocumentLifecycleService } from '../transport-documents/document-lifecycle.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';

const OPS_STATUSES: PermitStatus[] = [
  PermitStatus.DRAFT,
  PermitStatus.GENERATED,
  PermitStatus.ISSUED,
  PermitStatus.ACTIVATED,
  PermitStatus.USED,
  PermitStatus.EXPIRED,
  PermitStatus.REVOKED,
  PermitStatus.CANCELLED,
];

@Injectable()
export class PermitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly validation: PermitValidationService,
    private readonly qr: PermitQrService,
    private readonly print: PermitPrintService,
    @Inject(forwardRef(() => DocumentLifecycleService))
    private readonly documents: DocumentLifecycleService,
    private readonly vehicleHistory: VehicleHistoryService,
    private readonly access: ResourceAccessService,
  ) {}

  async list(query: ListPermitsQueryDto, actor: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PermitWhereInput = {
      AND: [{ transportRequest: this.access.caseListWhere(actor, query) }],
    };

    if (query.status) where.status = query.status;
    if (query.companyId && this.access.isOpsReader(actor)) {
      where.transportRequest = { companyId: query.companyId };
    }
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { permitNumber: { contains: q, mode: 'insensitive' } },
        {
          transportRequest: {
            OR: [
              { caseNumber: { contains: q, mode: 'insensitive' } },
              { requestNumber: { contains: q, mode: 'insensitive' } },
              { company: { name: { contains: q, mode: 'insensitive' } } },
            ],
          },
        },
      ];
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.permit.count({ where }),
      this.prisma.permit.findMany({
        where,
        include: {
          transportRequest: {
            select: {
              id: true,
              caseNumber: true,
              requestNumber: true,
              status: true,
              company: { select: { id: true, name: true } },
            },
          },
          _count: { select: { transportDocuments: true } },
        },
        orderBy: { createdAt: 'desc' },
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
    const groups = await this.prisma.permit.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    const byStatus = Object.fromEntries(
      OPS_STATUSES.map((s) => [s, 0]),
    ) as Record<string, number>;
    for (const g of groups) {
      byStatus[g.status] = g._count._all;
    }
    return {
      byStatus,
      total: groups.reduce((sum, g) => sum + g._count._all, 0),
      generated: byStatus[PermitStatus.GENERATED] ?? 0,
      activated: byStatus[PermitStatus.ACTIVATED] ?? 0,
      issued: byStatus[PermitStatus.ISSUED] ?? 0,
      used: byStatus[PermitStatus.USED] ?? 0,
      expired: byStatus[PermitStatus.EXPIRED] ?? 0,
      revoked: byStatus[PermitStatus.REVOKED] ?? 0,
      cancelled: byStatus[PermitStatus.CANCELLED] ?? 0,
    };
  }

  async findOne(id: string, actor?: AuthUser) {
    const permit = await this.prisma.permit.findUnique({
      where: { id },
      include: {
        transportRequest: {
          include: {
            company: true,
            cargoCategory: true,
            slots: {
              include: {
                vehicle: true,
                driverUser: {
                  select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    status: true,
                  },
                },
                transportDocument: true,
              },
              orderBy: { slotIndex: 'asc' },
            },
          },
        },
        transportDocuments: {
          include: {
            vehicle: { select: { id: true, plateNumber: true, vehicleType: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        revokedBy: { select: { id: true, fullName: true, email: true } },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');
    if (actor) await this.access.assertCanViewPermit(id, actor);

    const validation = await this.validation.validateByPermitId(id);
    return { ...permit, validation };
  }

  async getValidation(id: string) {
    return this.validation.validateByPermitId(id);
  }

  async evaluate(id: string, actor: AuthUser) {
    const permit = await this.prisma.permit.findUnique({ where: { id } });
    if (!permit) throw new NotFoundException('Permit not found');
    const result = await this.validation.evaluateAndAdvance(
      permit.transportRequestId,
      actor.id,
    );
    const fresh = await this.findOne(id);
    return { ...result, permit: fresh };
  }

  async revoke(id: string, dto: RevokePermitDto, actor: AuthUser) {
    const permit = await this.prisma.permit.findUnique({
      where: { id },
      include: {
        transportRequest: {
          select: {
            id: true,
            caseNumber: true,
            requestNumber: true,
            createdById: true,
          },
        },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');
    if (
      (
        [
          PermitStatus.USED,
          PermitStatus.REVOKED,
          PermitStatus.CANCELLED,
        ] as PermitStatus[]
      ).includes(permit.status)
    ) {
      throw new BadRequestException(
        `Cannot revoke permit in status ${permit.status}`,
      );
    }

    const updated = await this.prisma.permit.update({
      where: { id },
      data: {
        status: PermitStatus.REVOKED,
        revokedAt: new Date(),
        revokedById: actor.id,
        revokeReason: dto.reason,
      },
    });

    await this.timeline.record({
      transportRequestId: permit.transportRequestId,
      eventType: CaseTimelineEventType.PERMIT_REVOKED,
      title: 'Permit Revoked',
      body: `Permit ${permit.permitNumber} revoked: ${dto.reason}`,
      actorUserId: actor.id,
      metadata: { permitId: id, reason: dto.reason },
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Permit',
      entityId: id,
      userId: actor.id,
      metadata: {
        from: permit.status,
        to: PermitStatus.REVOKED,
        reason: dto.reason,
      },
    });
    await this.vehicleHistory.recordForCaseVehicles(
      permit.transportRequestId,
      {
        eventType: VehicleHistoryEventType.PERMIT_REVOKED,
        eventTitle: 'Permit revoked',
        permitId: id,
        actorUserId: actor.id,
      },
    );

    if (permit.transportRequest.createdById) {
      const caseNumber =
        permit.transportRequest.caseNumber ||
        permit.transportRequest.requestNumber;
      await this.notifications.notify(
        permit.transportRequest.createdById,
        'Permit revoked',
        `Permit ${permit.permitNumber} for case ${caseNumber} was revoked.`,
        `/permits/${id}`,
      );
    }

    await this.documents
      .cascadePermitTerminal(
        permit.transportRequestId,
        PermitStatus.REVOKED,
        actor.id,
      )
      .catch(() => undefined);

    return updated;
  }

  async getQr(id: string) {
    const permit = await this.prisma.permit.findUnique({
      where: { id },
      include: {
        transportRequest: {
          select: { caseNumber: true, requestNumber: true },
        },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');

    const official =
      permit.status === PermitStatus.ACTIVATED ||
      permit.status === PermitStatus.ISSUED ||
      permit.status === PermitStatus.USED;

    if (!permit.qrCodeData || !permit.digitalSignature) {
      return {
        available: false,
        official,
        status: permit.status,
        message: 'QR not generated yet — permit must be issued/activated',
      };
    }

    const verify = this.qr.verify(permit.qrCodeData, permit.permitNumber);
    return {
      available: true,
      official,
      status: permit.status,
      permitNumber: permit.permitNumber,
      qrCodeData: permit.qrCodeData,
      digitalSignature: permit.digitalSignature,
      verify,
    };
  }

  async getPrintHtml(id: string) {
    return this.print.renderHtml(id);
  }

  async verifyByNumber(permitNumber: string) {
    const permit = await this.prisma.permit.findUnique({
      where: { permitNumber },
      include: {
        transportRequest: {
          select: {
            id: true,
            caseNumber: true,
            requestNumber: true,
            status: true,
            company: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');

    const signatureOk = permit.qrCodeData
      ? this.qr.verify(permit.qrCodeData, permit.permitNumber)
      : { valid: false, reason: 'NO_QR' as const };

    return {
      permitNumber: permit.permitNumber,
      status: permit.status,
      issueDate: permit.issueDate,
      expiryDate: permit.expiryDate,
      issuedAt: permit.issuedAt,
      activatedAt: permit.activatedAt,
      transportRequest: permit.transportRequest,
      signature: signatureOk,
    };
  }
}

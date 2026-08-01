import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  CaseTimelineEventType,
  DocumentTimelineEventType,
  PermitStatus,
  TransportDocumentStatus,
  VehicleHistoryEventType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { DocumentValidationService } from './document-validation.service';
import { DocumentQrService } from './document-qr.service';
import { DocumentTimelineService } from './document-timeline.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';

@Injectable()
export class DocumentLifecycleService {
  private readonly logger = new Logger(DocumentLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly caseTimeline: TransportCaseTimelineService,
    private readonly docTimeline: DocumentTimelineService,
    private readonly validation: DocumentValidationService,
    private readonly qr: DocumentQrService,
    private readonly vehicleHistory: VehicleHistoryService,
  ) {}

  async nextDocumentNumber() {
    const count = await this.prisma.transportDocument.count();
    const year = new Date().getFullYear();
    return `TD-${year}-${String(count + 1).padStart(6, '0')}`;
  }

  async createPreparedFromSlot(slotId: string, actorUserId?: string) {
    const validation = await this.validation.validatePreparedCreate(slotId);
    if (!validation.ok) {
      throw new BadRequestException({
        message: 'Document preparation validation failed',
        errors: validation.failures,
      });
    }

    const slot = await this.prisma.requestVehicleSlot.findUniqueOrThrow({
      where: { id: slotId },
      include: {
        vehicle: { include: { trailer: true } },
        driverUser: true,
        transportRequest: { include: { permit: true, company: true } },
      },
    });

    const permit = slot.transportRequest.permit!;
    const docNumber = await this.nextDocumentNumber();
    const weightPerTruck =
      Number(slot.transportRequest.weightTons) /
      slot.transportRequest.numberOfTrucks;

    const document = await this.prisma.transportDocument.create({
      data: {
        documentNumber: docNumber,
        status: TransportDocumentStatus.PREPARED,
        transportRequestId: slot.transportRequestId,
        permitId: permit.id,
        slotId: slot.id,
        vehicleId: slot.vehicleId!,
        trailerId: slot.vehicle?.trailer?.id ?? null,
        driverUserId: slot.driverUserId,
        driverName: slot.driverUser?.fullName ?? null,
        licenseNumberSnapshot: slot.driverUser?.licenseNumber ?? null,
        companyId: slot.transportRequest.companyId,
        cargoCategoryId: slot.transportRequest.cargoCategoryId,
        origin: slot.transportRequest.loadingLocation,
        destination: slot.transportRequest.unloadingLocation,
        loadingLocation: slot.transportRequest.loadingLocation,
        unloadingLocation: slot.transportRequest.unloadingLocation,
        weightTons: weightPerTruck,
        cargoName: slot.transportRequest.cargoName,
        issuedById: actorUserId,
        estimatedDeparture: slot.transportRequest.requestedDeliveryDate,
        preparedAt: new Date(),
      },
    });

    await this.docTimeline.record({
      documentId: document.id,
      eventType: DocumentTimelineEventType.PREPARED,
      title: 'Document prepared',
      body: `Operational record ${docNumber} created at yard confirmation`,
      actorUserId,
      metadata: { slotId },
    });

    await this.caseTimeline.record({
      transportRequestId: slot.transportRequestId,
      eventType: CaseTimelineEventType.DOCUMENT_PREPARED,
      title: 'Transport document prepared',
      body: `Document ${docNumber} prepared (not yet official)`,
      actorUserId,
      metadata: { documentId: document.id, documentNumber: docNumber, slotId },
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'TransportDocument',
      entityId: document.id,
      userId: actorUserId,
      metadata: { status: TransportDocumentStatus.PREPARED, documentNumber: docNumber },
    });
    await this.vehicleHistory.recordEvent({
      vehicleId: document.vehicleId,
      eventType: VehicleHistoryEventType.DOCUMENT_PREPARED,
      eventTitle: 'Transport document prepared',
      transportRequestId: document.transportRequestId,
      permitId: document.permitId,
      transportDocumentId: document.id,
      actorUserId,
    });

    return document;
  }

  /**
   * Promote all PREPARED documents for a case when permit is ISSUED/ACTIVATED/USED.
   */
  async promotePreparedForRequest(
    transportRequestId: string,
    actorUserId?: string,
  ) {
    const permit = await this.prisma.permit.findUnique({
      where: { transportRequestId },
    });
    if (!permit) return { promoted: 0 };

    const docs = await this.prisma.transportDocument.findMany({
      where: {
        transportRequestId,
        status: TransportDocumentStatus.PREPARED,
      },
      include: {
        vehicle: true,
        driverUser: true,
        company: true,
        transportRequest: true,
        permit: true,
      },
    });

    let promoted = 0;
    for (const doc of docs) {
      const check = this.validation.canPromote(doc.status, permit.status);
      if (!check.ok) continue;
      await this.promoteOne(doc.id, actorUserId);
      promoted += 1;
    }

    if (promoted > 0) {
      this.logger.log(
        `Promoted ${promoted} PREPARED document(s) for request ${transportRequestId}`,
      );
    }
    return { promoted };
  }

  async promoteOne(documentId: string, actorUserId?: string) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id: documentId },
      include: {
        vehicle: true,
        driverUser: true,
        company: true,
        transportRequest: true,
        permit: true,
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');

    const check = this.validation.canPromote(doc.status, doc.permit.status);
    if (!check.ok) {
      throw new BadRequestException({
        message: 'Cannot promote document',
        errors: check.failures,
      });
    }

    const caseNumber =
      doc.transportRequest.caseNumber || doc.transportRequest.requestNumber;
    const { qrCodeData, verificationHash } = this.qr.generate({
      documentId: doc.id,
      documentNumber: doc.documentNumber,
      permitNumber: doc.permit.permitNumber,
      caseNumber,
      companyName: doc.company?.name ?? '—',
      vehiclePlate: doc.vehicle.plateNumber,
      driverName: doc.driverName ?? doc.driverUser?.fullName ?? '—',
      cargoName: doc.cargoName,
      weightTons: String(doc.weightTons),
      origin: doc.origin,
      destination: doc.destination,
      status: TransportDocumentStatus.GENERATED,
    });

    const updated = await this.prisma.transportDocument.update({
      where: { id: documentId },
      data: {
        status: TransportDocumentStatus.GENERATED,
        generatedAt: new Date(),
        qrCodeData,
        verificationHash,
      },
    });

    await this.docTimeline.record({
      documentId,
      eventType: DocumentTimelineEventType.GENERATED,
      title: 'Document generated',
      body: 'Official transport document generated after permit issuance',
      actorUserId,
    });

    await this.caseTimeline.record({
      transportRequestId: doc.transportRequestId,
      eventType: CaseTimelineEventType.DOCUMENT_GENERATED,
      title: 'Transport document generated',
      body: `Document ${doc.documentNumber} is now official`,
      actorUserId,
      metadata: { documentId, documentNumber: doc.documentNumber },
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportDocument',
      entityId: documentId,
      userId: actorUserId,
      metadata: {
        from: TransportDocumentStatus.PREPARED,
        to: TransportDocumentStatus.GENERATED,
      },
    });

    await this.notifyStakeholders(
      doc,
      'Document generated',
      `Transport document ${doc.documentNumber} has been officially generated.`,
    );
    await this.vehicleHistory.recordEvent({
      vehicleId: doc.vehicleId,
      eventType: VehicleHistoryEventType.DOCUMENT_GENERATED,
      eventTitle: 'Transport document generated',
      transportRequestId: doc.transportRequestId,
      permitId: doc.permitId,
      transportDocumentId: doc.id,
      actorUserId,
    });

    return updated;
  }

  async transition(
    documentId: string,
    to: TransportDocumentStatus,
    actorUserId?: string,
    extra?: {
      reason?: string;
      notes?: string;
    },
  ) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id: documentId },
      include: {
        vehicle: true,
        driverUser: true,
        company: true,
        transportRequest: true,
        permit: true,
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');
    this.assertTransition(doc.status, to);

    const data: Record<string, unknown> = { status: to };
    let eventType: DocumentTimelineEventType = DocumentTimelineEventType.NOTE;
    let caseEvent: CaseTimelineEventType | null = null;
    let title = `Document → ${to}`;

    switch (to) {
      case TransportDocumentStatus.PRINTED:
        data.printedAt = doc.printedAt ?? new Date();
        eventType = DocumentTimelineEventType.PRINTED;
        caseEvent = CaseTimelineEventType.DOCUMENT_PRINTED;
        title = 'Document printed';
        break;
      case TransportDocumentStatus.ISSUED:
        data.officiallyIssuedAt = new Date();
        eventType = DocumentTimelineEventType.ISSUED;
        caseEvent = CaseTimelineEventType.DOCUMENT_ISSUED;
        title = 'Document issued to driver';
        break;
      case TransportDocumentStatus.IN_USE:
        data.inUseAt = new Date();
        eventType = DocumentTimelineEventType.IN_USE;
        caseEvent = CaseTimelineEventType.DOCUMENT_IN_USE;
        title = 'Document in use';
        break;
      case TransportDocumentStatus.COMPLETED:
        data.completedAt = new Date();
        eventType = DocumentTimelineEventType.COMPLETED;
        caseEvent = CaseTimelineEventType.DOCUMENT_COMPLETED;
        title = 'Document completed';
        break;
      case TransportDocumentStatus.CANCELLED:
        data.cancelledAt = new Date();
        data.cancellationReason = extra?.reason;
        eventType = DocumentTimelineEventType.CANCELLED;
        caseEvent = CaseTimelineEventType.DOCUMENT_CANCELLED;
        title = 'Document cancelled';
        break;
      case TransportDocumentStatus.EXPIRED:
        eventType = DocumentTimelineEventType.EXPIRED;
        caseEvent = CaseTimelineEventType.DOCUMENT_EXPIRED;
        title = 'Document expired';
        break;
      case TransportDocumentStatus.VOID:
        data.voidedAt = new Date();
        data.voidReason = extra?.reason;
        data.voidedSlotId = doc.slotId;
        data.slotId = null;
        eventType = DocumentTimelineEventType.VOIDED;
        caseEvent = CaseTimelineEventType.DOCUMENT_VOIDED;
        title = 'Document voided';
        break;
      default:
        break;
    }
    if (extra?.notes) data.notes = extra.notes;

    const updated = await this.prisma.transportDocument.update({
      where: { id: documentId },
      data,
    });

    await this.docTimeline.record({
      documentId,
      eventType,
      title,
      body: extra?.reason,
      actorUserId,
      metadata: { from: doc.status, to },
    });

    if (caseEvent) {
      await this.caseTimeline.record({
        transportRequestId: doc.transportRequestId,
        eventType: caseEvent,
        title,
        body: `${doc.documentNumber}: ${extra?.reason ?? to}`,
        actorUserId,
        metadata: { documentId, documentNumber: doc.documentNumber },
      });
    }

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'TransportDocument',
      entityId: documentId,
      userId: actorUserId,
      metadata: { from: doc.status, to, reason: extra?.reason },
    });
    const historyEventType: Partial<
      Record<TransportDocumentStatus, VehicleHistoryEventType>
    > = {
      [TransportDocumentStatus.PRINTED]:
        VehicleHistoryEventType.DOCUMENT_PRINTED,
      [TransportDocumentStatus.ISSUED]:
        VehicleHistoryEventType.DOCUMENT_ISSUED,
      [TransportDocumentStatus.IN_USE]:
        VehicleHistoryEventType.DOCUMENT_IN_USE,
      [TransportDocumentStatus.COMPLETED]:
        VehicleHistoryEventType.DOCUMENT_COMPLETED,
      [TransportDocumentStatus.CANCELLED]:
        VehicleHistoryEventType.DOCUMENT_CANCELLED,
      [TransportDocumentStatus.VOID]: VehicleHistoryEventType.DOCUMENT_VOID,
    };
    const historyEvent = historyEventType[to];
    if (historyEvent) {
      await this.vehicleHistory.recordEvent({
        vehicleId: doc.vehicleId,
        eventType: historyEvent,
        eventTitle: title,
        transportRequestId: doc.transportRequestId,
        permitId: doc.permitId,
        transportDocumentId: doc.id,
        actorUserId,
      });
    }

    if (
      to === TransportDocumentStatus.ISSUED ||
      to === TransportDocumentStatus.CANCELLED ||
      to === TransportDocumentStatus.EXPIRED
    ) {
      await this.notifyStakeholders(
        doc,
        title,
        `Transport document ${doc.documentNumber}: ${title}`,
      );
    }

    return updated;
  }

  async completeForRequest(transportRequestId: string, actorUserId?: string) {
    const docs = await this.prisma.transportDocument.findMany({
      where: {
        transportRequestId,
        status: {
          in: [
            TransportDocumentStatus.ISSUED,
            TransportDocumentStatus.IN_USE,
            TransportDocumentStatus.PRINTED,
            TransportDocumentStatus.GENERATED,
          ],
        },
      },
    });
    for (const doc of docs) {
      if (
        doc.status === TransportDocumentStatus.ISSUED ||
        doc.status === TransportDocumentStatus.IN_USE
      ) {
        await this.transition(
          doc.id,
          TransportDocumentStatus.COMPLETED,
          actorUserId,
        );
      }
    }
  }

  async cascadePermitTerminal(
    transportRequestId: string,
    permitStatus: PermitStatus,
    actorUserId?: string,
  ) {
    const docs = await this.prisma.transportDocument.findMany({
      where: {
        transportRequestId,
        status: {
          notIn: [
            TransportDocumentStatus.COMPLETED,
            TransportDocumentStatus.CANCELLED,
            TransportDocumentStatus.EXPIRED,
            TransportDocumentStatus.VOID,
          ],
        },
      },
    });

    for (const doc of docs) {
      if (permitStatus === PermitStatus.EXPIRED) {
        await this.transition(
          doc.id,
          TransportDocumentStatus.EXPIRED,
          actorUserId,
        );
      } else if (
        permitStatus === PermitStatus.CANCELLED ||
        permitStatus === PermitStatus.REVOKED
      ) {
        if (doc.status === TransportDocumentStatus.PREPARED) {
          await this.transition(
            doc.id,
            TransportDocumentStatus.CANCELLED,
            actorUserId,
            { reason: `Permit ${permitStatus}` },
          );
        } else {
          await this.transition(
            doc.id,
            TransportDocumentStatus.CANCELLED,
            actorUserId,
            { reason: `Permit ${permitStatus}` },
          );
        }
      }
    }
  }

  private assertTransition(
    from: TransportDocumentStatus,
    to: TransportDocumentStatus,
  ) {
    const allowed: Record<TransportDocumentStatus, TransportDocumentStatus[]> = {
      PREPARED: [
        TransportDocumentStatus.GENERATED,
        TransportDocumentStatus.CANCELLED,
        TransportDocumentStatus.EXPIRED,
        TransportDocumentStatus.VOID,
      ],
      GENERATED: [
        TransportDocumentStatus.PRINTED,
        TransportDocumentStatus.CANCELLED,
        TransportDocumentStatus.EXPIRED,
        TransportDocumentStatus.VOID,
      ],
      PRINTED: [
        TransportDocumentStatus.ISSUED,
        TransportDocumentStatus.PRINTED,
        TransportDocumentStatus.CANCELLED,
        TransportDocumentStatus.EXPIRED,
        TransportDocumentStatus.VOID,
      ],
      ISSUED: [
        TransportDocumentStatus.IN_USE,
        TransportDocumentStatus.COMPLETED,
        TransportDocumentStatus.CANCELLED,
        TransportDocumentStatus.EXPIRED,
        TransportDocumentStatus.VOID,
      ],
      IN_USE: [
        TransportDocumentStatus.COMPLETED,
        TransportDocumentStatus.CANCELLED,
        TransportDocumentStatus.EXPIRED,
        TransportDocumentStatus.VOID,
      ],
      COMPLETED: [],
      CANCELLED: [],
      EXPIRED: [],
      VOID: [],
    };

    if (from === to && to === TransportDocumentStatus.PRINTED) return;
    if (!allowed[from]?.includes(to)) {
      throw new BadRequestException(
        `Illegal document transition ${from} → ${to}`,
      );
    }
  }

  private async notifyStakeholders(
    doc: {
      id: string;
      documentNumber: string;
      driverUserId: string | null;
      transportRequest: { createdById: string | null };
    },
    title: string,
    body: string,
  ) {
    const link = `/documents/${doc.id}`;
    if (doc.transportRequest.createdById) {
      await this.notifications.notify(
        doc.transportRequest.createdById,
        title,
        body,
        link,
      );
    }
    if (doc.driverUserId) {
      await this.notifications.notify(doc.driverUserId, title, body, link);
    }
  }
}

import { Inject, Injectable, Logger, NotFoundException, forwardRef } from '@nestjs/common';
import {
  AuditAction,
  CaseAllocationStatus,
  CaseTimelineEventType,
  CompanyStatus,
  PermitStatus,
  SlotStatus,
  TransportRequestStatus,
  UserStatus,
  VehicleHistoryEventType,
  VehicleStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransportCaseTimelineService } from '../transport-requests/transport-case-timeline.service';
import { PermitQrService } from './permit-qr.service';
import { DocumentLifecycleService } from '../transport-documents/document-lifecycle.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';

export type ValidationFailure = { code: string; message: string };

export type ValidationResult = {
  ok: boolean;
  failures: ValidationFailure[];
  checks: Array<{
    code: string;
    label: string;
    passed: boolean;
    message?: string;
  }>;
};

type SlotForValidation = {
  id: string;
  status: SlotStatus;
  transportDocument: { id: string } | null;
  vehicle: {
    id: string;
    status: VehicleStatus;
    deletedAt: Date | null;
  } | null;
  driverUser: { id: string; status: UserStatus } | null;
};

type PermitForValidation = {
  id: string;
  permitNumber: string;
  status: PermitStatus;
  expiryDate: Date;
  issuedAt: Date | null;
  transportRequest: {
    id: string;
    caseNumber: string | null;
    requestNumber: string;
    status: TransportRequestStatus;
    allocationStatus: CaseAllocationStatus;
    readyForQueue: boolean;
    createdById: string | null;
    company: { id: string; status: CompanyStatus } | null;
    slots: SlotForValidation[];
  };
};

const CASE_ELIGIBLE: TransportRequestStatus[] = [
  TransportRequestStatus.APPROVED,
  TransportRequestStatus.ASSIGNED,
  TransportRequestStatus.LOADING,
  TransportRequestStatus.IN_TRANSIT,
];

const YARD_READY: SlotStatus[] = [
  SlotStatus.DOCUMENT_ISSUED,
  SlotStatus.READY_FOR_LOADING,
];

const TERMINAL: PermitStatus[] = [
  PermitStatus.USED,
  PermitStatus.EXPIRED,
  PermitStatus.REVOKED,
  PermitStatus.CANCELLED,
];

const ADVANCEABLE: PermitStatus[] = [
  PermitStatus.DRAFT,
  PermitStatus.GENERATED,
  PermitStatus.ISSUED,
  PermitStatus.ACTIVE,
];

@Injectable()
export class PermitValidationService {
  private readonly logger = new Logger(PermitValidationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly timeline: TransportCaseTimelineService,
    private readonly qr: PermitQrService,
    @Inject(forwardRef(() => DocumentLifecycleService))
    private readonly documents: DocumentLifecycleService,
    private readonly vehicleHistory: VehicleHistoryService,
  ) {}

  async validateByPermitId(permitId: string): Promise<ValidationResult> {
    const permit = await this.loadPermit({ id: permitId });
    if (!permit) throw new NotFoundException('Permit not found');
    return this.runChecks(permit);
  }

  async validateByTransportRequestId(
    transportRequestId: string,
  ): Promise<ValidationResult | null> {
    const permit = await this.loadPermit({ transportRequestId });
    if (!permit) return null;
    return this.runChecks(permit);
  }

  /**
   * Re-run validation; if ok and permit is advanceable, issue + activate.
   * Safe to call from queue/allocation hooks (no-ops when not ready).
   */
  async evaluateAndAdvance(
    transportRequestId: string,
    actorUserId?: string,
  ): Promise<{
    advanced: boolean;
    permitId: string | null;
    status: PermitStatus | null;
    validation: ValidationResult | null;
  }> {
    const permit = await this.loadPermit({ transportRequestId });
    if (!permit) {
      return {
        advanced: false,
        permitId: null,
        status: null,
        validation: null,
      };
    }

    if (TERMINAL.includes(permit.status)) {
      const validation = this.runChecks(permit);
      await this.persistSnapshot(permit.id, validation);
      return {
        advanced: false,
        permitId: permit.id,
        status: permit.status,
        validation,
      };
    }

    if (
      permit.expiryDate.getTime() < Date.now() &&
      (ADVANCEABLE.includes(permit.status) ||
        permit.status === PermitStatus.ACTIVATED ||
        permit.status === PermitStatus.ISSUED)
    ) {
      await this.expirePermit(permit.id, transportRequestId, actorUserId);
      const validation = await this.validateByPermitId(permit.id);
      return {
        advanced: true,
        permitId: permit.id,
        status: PermitStatus.EXPIRED,
        validation,
      };
    }

    const validation = this.runChecks(permit);
    await this.persistSnapshot(permit.id, validation);

    if (!validation.ok || !ADVANCEABLE.includes(permit.status)) {
      return {
        advanced: false,
        permitId: permit.id,
        status: permit.status,
        validation,
      };
    }

    const caseNumber =
      permit.transportRequest.caseNumber ||
      permit.transportRequest.requestNumber;
    const { qrCodeData, digitalSignature, issuedAt } = this.qr.generate({
      permitId: permit.id,
      permitNumber: permit.permitNumber,
      caseNumber,
      expiryDate: permit.expiryDate,
    });
    const activatedAt = new Date();

    // Write ISSUED then ACTIVATED for audit clarity
    await this.prisma.permit.update({
      where: { id: permit.id },
      data: {
        status: PermitStatus.ISSUED,
        qrCodeData,
        digitalSignature,
        issuedAt: permit.issuedAt ?? issuedAt,
        validationSnapshot: validation as object,
      },
    });
    await this.vehicleHistory.recordForCaseVehicles(transportRequestId, {
      eventType: VehicleHistoryEventType.PERMIT_ISSUED,
      eventTitle: 'Permit issued',
      permitId: permit.id,
      actorUserId,
    });

    const updated = await this.prisma.permit.update({
      where: { id: permit.id },
      data: {
        status: PermitStatus.ACTIVATED,
        activatedAt,
      },
    });
    await this.vehicleHistory.recordForCaseVehicles(transportRequestId, {
      eventType: VehicleHistoryEventType.PERMIT_ACTIVATED,
      eventTitle: 'Permit activated',
      permitId: permit.id,
      actorUserId,
      occurredAt: activatedAt,
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.PERMIT_ISSUED,
      title: 'Permit Issued',
      body: `Permit ${permit.permitNumber} issued with QR signature`,
      actorUserId,
      metadata: { permitId: permit.id, status: PermitStatus.ISSUED },
    });

    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.PERMIT_ACTIVATED,
      title: 'Permit Activated',
      body: `Permit ${permit.permitNumber} activated — all vehicles yard-ready`,
      actorUserId,
      metadata: { permitId: permit.id, status: PermitStatus.ACTIVATED },
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Permit',
      entityId: permit.id,
      userId: actorUserId,
      metadata: {
        from: permit.status,
        to: PermitStatus.ACTIVATED,
        via: 'evaluateAndAdvance',
      },
    });

    if (permit.transportRequest.createdById) {
      await this.notifications.notify(
        permit.transportRequest.createdById,
        'Permit activated',
        `Permit ${permit.permitNumber} for case ${caseNumber} is now activated.`,
        `/permits/${permit.id}`,
      );
    }

    this.logger.log(
      `Permit ${permit.permitNumber} advanced ${permit.status} → ACTIVATED`,
    );

    await this.documents
      .promotePreparedForRequest(transportRequestId, actorUserId)
      .catch((err) =>
        this.logger.error('Document promote after permit activation failed', err),
      );

    return {
      advanced: true,
      permitId: updated.id,
      status: updated.status,
      validation,
    };
  }

  async expireDuePermits() {
    const now = new Date();
    const due = await this.prisma.permit.findMany({
      where: {
        expiryDate: { lt: now },
        status: {
          in: [
            PermitStatus.ISSUED,
            PermitStatus.ACTIVATED,
            PermitStatus.GENERATED,
            PermitStatus.ACTIVE,
          ],
        },
      },
      select: { id: true, transportRequestId: true },
    });

    for (const p of due) {
      await this.expirePermit(p.id, p.transportRequestId);
      await this.documents
        .cascadePermitTerminal(p.transportRequestId, PermitStatus.EXPIRED)
        .catch(() => undefined);
    }
    return { expired: due.length };
  }

  runChecks(permit: PermitForValidation): ValidationResult {
    const tr = permit.transportRequest;
    const slots = tr.slots;
    const failures: ValidationFailure[] = [];
    const checks: ValidationResult['checks'] = [];

    const push = (
      code: string,
      label: string,
      passed: boolean,
      message?: string,
    ) => {
      checks.push({ code, label, passed, message });
      if (!passed && message) failures.push({ code, message });
    };

    const caseOk = CASE_ELIGIBLE.includes(tr.status);
    push(
      'CASE_APPROVED',
      'Case approved or in progress',
      caseOk,
      caseOk
        ? undefined
        : `Case status ${tr.status} is not eligible for permit activation`,
    );

    const allocOk =
      tr.allocationStatus === CaseAllocationStatus.CONFIRMED &&
      tr.readyForQueue === true;
    push(
      'ALLOCATION_CONFIRMED',
      'Allocation confirmed and queue-ready',
      allocOk,
      allocOk
        ? undefined
        : 'Allocation must be CONFIRMED with readyForQueue=true',
    );

    const hasSlots = slots.length > 0;
    push(
      'SLOTS_PRESENT',
      'Allocated vehicle slots exist',
      hasSlots,
      hasSlots ? undefined : 'No non-cancelled vehicle slots on case',
    );

    const missingDocs = slots.filter((s) => !s.transportDocument);
    const docsOk = hasSlots && missingDocs.length === 0;
    push(
      'DOCUMENTS_PRESENT',
      'Transport document on every slot',
      docsOk,
      docsOk
        ? undefined
        : `Missing documents on ${missingDocs.length} slot(s)`,
    );

    const notReady = slots.filter((s) => !YARD_READY.includes(s.status));
    const yardOk = hasSlots && notReady.length === 0;
    push(
      'ALL_VEHICLES_YARD_READY',
      'All vehicles DOCUMENT_ISSUED or READY_FOR_LOADING',
      yardOk,
      yardOk
        ? undefined
        : `${notReady.length} slot(s) not yet yard-ready`,
    );

    const companyOk = tr.company?.status === CompanyStatus.ACTIVE;
    push(
      'COMPANY_ACTIVE',
      'Company is ACTIVE',
      companyOk,
      companyOk ? undefined : 'Company is not ACTIVE',
    );

    const inactiveVehicles = slots.filter(
      (s) =>
        !s.vehicle ||
        s.vehicle.deletedAt != null ||
        s.vehicle.status !== VehicleStatus.ACTIVE,
    );
    const vehiclesOk = hasSlots && inactiveVehicles.length === 0;
    push(
      'VEHICLES_ACTIVE',
      'All slot vehicles ACTIVE',
      vehiclesOk,
      vehiclesOk
        ? undefined
        : `${inactiveVehicles.length} vehicle(s) inactive or missing`,
    );

    const inactiveDrivers = slots.filter(
      (s) => !s.driverUser || s.driverUser.status !== UserStatus.ACTIVE,
    );
    const driversOk = hasSlots && inactiveDrivers.length === 0;
    push(
      'DRIVERS_ACTIVE',
      'All slot drivers ACTIVE',
      driversOk,
      driversOk
        ? undefined
        : `${inactiveDrivers.length} driver(s) inactive or missing`,
    );

    const notTerminal = !TERMINAL.includes(permit.status);
    push(
      'PERMIT_NOT_TERMINAL',
      'Permit not USED/EXPIRED/REVOKED/CANCELLED',
      notTerminal,
      notTerminal
        ? undefined
        : `Permit is terminal (${permit.status})`,
    );

    const notExpired = permit.expiryDate.getTime() >= Date.now();
    push(
      'NOT_PAST_EXPIRY',
      'Permit not past expiry date',
      notExpired,
      notExpired ? undefined : 'Permit expiryDate is in the past',
    );

    return { ok: failures.length === 0, failures, checks };
  }

  private async loadPermit(where: {
    id?: string;
    transportRequestId?: string;
  }): Promise<PermitForValidation | null> {
    return this.prisma.permit.findFirst({
      where: {
        ...(where.id ? { id: where.id } : {}),
        ...(where.transportRequestId
          ? { transportRequestId: where.transportRequestId }
          : {}),
      },
      include: {
        transportRequest: {
          include: {
            company: true,
            slots: {
              where: { status: { not: SlotStatus.CANCELLED } },
              include: {
                vehicle: true,
                driverUser: true,
                transportDocument: true,
              },
              orderBy: { slotIndex: 'asc' },
            },
          },
        },
      },
    }) as Promise<PermitForValidation | null>;
  }

  private async expirePermit(
    permitId: string,
    transportRequestId: string,
    actorUserId?: string,
  ) {
    await this.prisma.permit.update({
      where: { id: permitId },
      data: { status: PermitStatus.EXPIRED },
    });
    await this.timeline.record({
      transportRequestId,
      eventType: CaseTimelineEventType.PERMIT_EXPIRED,
      title: 'Permit Expired',
      body: 'Permit expired past expiry date',
      actorUserId,
      metadata: { permitId },
    });
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Permit',
      entityId: permitId,
      userId: actorUserId,
      metadata: { to: PermitStatus.EXPIRED },
    });
    await this.vehicleHistory.recordForCaseVehicles(transportRequestId, {
      eventType: VehicleHistoryEventType.PERMIT_EXPIRED,
      eventTitle: 'Permit expired',
      permitId,
      actorUserId,
    });
  }

  private async persistSnapshot(
    permitId: string,
    validation: ValidationResult,
  ) {
    await this.prisma.permit.update({
      where: { id: permitId },
      data: { validationSnapshot: validation as object },
    });
  }
}

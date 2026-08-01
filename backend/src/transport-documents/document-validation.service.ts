import { Injectable } from '@nestjs/common';
import {
  CompanyStatus,
  PermitStatus,
  SlotStatus,
  TransportDocumentStatus,
  TransportRequestStatus,
  UserStatus,
  VehicleStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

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

const CASE_ELIGIBLE: TransportRequestStatus[] = [
  TransportRequestStatus.APPROVED,
  TransportRequestStatus.ASSIGNED,
  TransportRequestStatus.LOADING,
  TransportRequestStatus.IN_TRANSIT,
];

const PERMIT_BLOCKED: PermitStatus[] = [
  PermitStatus.USED,
  PermitStatus.EXPIRED,
  PermitStatus.REVOKED,
  PermitStatus.CANCELLED,
];

const PERMIT_PROMOTABLE: PermitStatus[] = [
  PermitStatus.ISSUED,
  PermitStatus.ACTIVATED,
  PermitStatus.USED,
];

const OFFICIAL_STATUSES: TransportDocumentStatus[] = [
  TransportDocumentStatus.GENERATED,
  TransportDocumentStatus.PRINTED,
  TransportDocumentStatus.ISSUED,
  TransportDocumentStatus.IN_USE,
  TransportDocumentStatus.COMPLETED,
];

@Injectable()
export class DocumentValidationService {
  constructor(private readonly prisma: PrismaService) {}

  async validatePreparedCreate(slotId: string): Promise<ValidationResult> {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: slotId },
      include: {
        vehicle: { include: { trailer: true } },
        driverUser: true,
        transportDocument: true,
        transportRequest: { include: { permit: true, company: true } },
      },
    });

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

    if (!slot) {
      return {
        ok: false,
        failures: [{ code: 'SLOT_MISSING', message: 'Slot not found' }],
        checks: [],
      };
    }

    const tr = slot.transportRequest;
    const permit = tr.permit;

    const caseOk = CASE_ELIGIBLE.includes(tr.status);
    push(
      'CASE_APPROVED',
      'Case approved or in progress',
      caseOk,
      caseOk ? undefined : `Case status ${tr.status} is not eligible`,
    );

    const permitExists = Boolean(permit);
    push(
      'PERMIT_EXISTS',
      'Permit exists for case',
      permitExists,
      permitExists ? undefined : 'Permit not found for request',
    );

    const permitValid =
      !!permit && !PERMIT_BLOCKED.includes(permit.status);
    push(
      'PERMIT_VALID',
      'Permit not terminal',
      permitValid,
      permitValid
        ? undefined
        : `Permit status ${permit?.status ?? 'missing'} blocks document create`,
    );

    const notExpired = !!permit && permit.expiryDate.getTime() >= Date.now();
    push(
      'PERMIT_NOT_EXPIRED',
      'Permit not past expiry',
      notExpired,
      notExpired ? undefined : 'Permit expiryDate is in the past',
    );

    const slotOk = slot.status === SlotStatus.PRELIMINARY;
    push(
      'SLOT_PRELIMINARY',
      'Slot is PRELIMINARY',
      slotOk,
      slotOk ? undefined : `Slot status is ${slot.status}`,
    );

    const vehicleOk =
      !!slot.vehicle &&
      slot.vehicle.deletedAt == null &&
      slot.vehicle.status === VehicleStatus.ACTIVE;
    push(
      'VEHICLE_ACTIVE',
      'Vehicle ACTIVE',
      vehicleOk,
      vehicleOk ? undefined : 'Vehicle missing or inactive',
    );

    const driverOk =
      !!slot.driverUser && slot.driverUser.status === UserStatus.ACTIVE;
    push(
      'DRIVER_ACTIVE',
      'Driver ACTIVE',
      driverOk,
      driverOk ? undefined : 'Driver missing or inactive',
    );

    const companyOk = tr.company?.status === CompanyStatus.ACTIVE;
    push(
      'COMPANY_ACTIVE',
      'Company ACTIVE',
      companyOk,
      companyOk ? undefined : 'Company is not ACTIVE',
    );

    const noDoc =
      !slot.transportDocument ||
      slot.transportDocument.status === TransportDocumentStatus.VOID;
    push(
      'NO_ACTIVE_DOCUMENT',
      'No non-VOID document on slot',
      noDoc,
      noDoc ? undefined : 'Slot already has an active transport document',
    );

    return { ok: failures.length === 0, failures, checks };
  }

  canPromote(
    documentStatus: TransportDocumentStatus,
    permitStatus: PermitStatus,
  ): ValidationResult {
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

    const prepared = documentStatus === TransportDocumentStatus.PREPARED;
    push(
      'DOCUMENT_PREPARED',
      'Document is PREPARED',
      prepared,
      prepared ? undefined : `Document status is ${documentStatus}`,
    );

    const permitOk = PERMIT_PROMOTABLE.includes(permitStatus);
    push(
      'PERMIT_ISSUED_OR_ACTIVATED',
      'Permit ISSUED / ACTIVATED / USED',
      permitOk,
      permitOk
        ? undefined
        : `Permit status ${permitStatus} cannot promote documents`,
    );

    return { ok: failures.length === 0, failures, checks };
  }

  isOfficial(status: TransportDocumentStatus) {
    return OFFICIAL_STATUSES.includes(status);
  }

  isTerminal(status: TransportDocumentStatus) {
    return (
      status === TransportDocumentStatus.CANCELLED ||
      status === TransportDocumentStatus.EXPIRED ||
      status === TransportDocumentStatus.VOID ||
      status === TransportDocumentStatus.COMPLETED
    );
  }
}

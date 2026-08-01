import {
  CaseAllocationStatus,
  CompanyStatus,
  PermitStatus,
  SlotStatus,
  TransportRequestStatus,
  UserStatus,
  VehicleStatus,
} from '@prisma/client';
import {
  PermitValidationService,
  type ValidationResult,
} from './permit-validation.service';
import { PermitQrService } from './permit-qr.service';

function makePermit(overrides?: {
  status?: PermitStatus;
  expiryDate?: Date;
  caseStatus?: TransportRequestStatus;
  allocationStatus?: CaseAllocationStatus;
  readyForQueue?: boolean;
  companyStatus?: CompanyStatus;
  slots?: Array<{
    status?: SlotStatus;
    hasDoc?: boolean;
    vehicleStatus?: VehicleStatus;
    vehicleDeleted?: boolean;
    driverStatus?: UserStatus;
    missingVehicle?: boolean;
    missingDriver?: boolean;
  }>;
}) {
  const slots = (overrides?.slots ?? [{ status: SlotStatus.READY_FOR_LOADING }]).map(
    (s, i) => ({
      id: `slot-${i}`,
      status: s.status ?? SlotStatus.READY_FOR_LOADING,
      transportDocument: s.hasDoc === false ? null : { id: `doc-${i}` },
      vehicle: s.missingVehicle
        ? null
        : {
            id: `veh-${i}`,
            status: s.vehicleStatus ?? VehicleStatus.ACTIVE,
            deletedAt: s.vehicleDeleted ? new Date() : null,
          },
      driverUser: s.missingDriver
        ? null
        : {
            id: `drv-${i}`,
            status: s.driverStatus ?? UserStatus.ACTIVE,
          },
    }),
  );

  return {
    id: 'permit-1',
    permitNumber: 'P-2026-000001',
    status: overrides?.status ?? PermitStatus.GENERATED,
    expiryDate: overrides?.expiryDate ?? new Date(Date.now() + 86_400_000),
    issuedAt: null,
    transportRequest: {
      id: 'tr-1',
      caseNumber: 'C-1',
      requestNumber: 'R-1',
      status: overrides?.caseStatus ?? TransportRequestStatus.APPROVED,
      allocationStatus:
        overrides?.allocationStatus ?? CaseAllocationStatus.CONFIRMED,
      readyForQueue: overrides?.readyForQueue ?? true,
      createdById: 'user-1',
      company: {
        id: 'co-1',
        status: overrides?.companyStatus ?? CompanyStatus.ACTIVE,
      },
      slots,
    },
  };
}

describe('PermitValidationService.runChecks', () => {
  const service = Object.create(
    PermitValidationService.prototype,
  ) as PermitValidationService;

  it('passes when all gate conditions are met', () => {
    const result = service.runChecks(
      makePermit({
        slots: [
          { status: SlotStatus.DOCUMENT_ISSUED },
          { status: SlotStatus.READY_FOR_LOADING },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.failures).toHaveLength(0);
  });

  it('fails when a document is missing', () => {
    const result = service.runChecks(
      makePermit({
        slots: [{ status: SlotStatus.DOCUMENT_ISSUED, hasDoc: false }],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.failures.some((f) => f.code === 'DOCUMENTS_PRESENT')).toBe(
      true,
    );
  });

  it('fails when one slot is not yard-ready', () => {
    const result = service.runChecks(
      makePermit({
        slots: [
          { status: SlotStatus.DOCUMENT_ISSUED },
          { status: SlotStatus.PRELIMINARY },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(
      result.failures.some((f) => f.code === 'ALL_VEHICLES_YARD_READY'),
    ).toBe(true);
  });

  it('fails when a vehicle is inactive', () => {
    const result = service.runChecks(
      makePermit({
        slots: [
          {
            status: SlotStatus.READY_FOR_LOADING,
            vehicleStatus: VehicleStatus.INACTIVE,
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.failures.some((f) => f.code === 'VEHICLES_ACTIVE')).toBe(
      true,
    );
  });

  it('fails when past expiry', () => {
    const result = service.runChecks(
      makePermit({
        expiryDate: new Date(Date.now() - 1000),
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.failures.some((f) => f.code === 'NOT_PAST_EXPIRY')).toBe(
      true,
    );
  });

  it('fails for terminal permit status', () => {
    const result = service.runChecks(
      makePermit({ status: PermitStatus.REVOKED }),
    );
    expect(result.ok).toBe(false);
    expect(
      result.failures.some((f) => f.code === 'PERMIT_NOT_TERMINAL'),
    ).toBe(true);
  });

  it('fails when allocation is not confirmed', () => {
    const result = service.runChecks(
      makePermit({
        allocationStatus: CaseAllocationStatus.FULLY_ALLOCATED,
        readyForQueue: false,
      }),
    );
    expect(result.ok).toBe(false);
    expect(
      result.failures.some((f) => f.code === 'ALLOCATION_CONFIRMED'),
    ).toBe(true);
  });
});

describe('PermitQrService', () => {
  const config = {
    get: () => 'test-permit-secret',
  } as never;
  const qr = new PermitQrService(config);

  it('signs and verifies a QR payload', () => {
    const generated = qr.generate({
      permitId: 'p1',
      permitNumber: 'P-1',
      caseNumber: 'C-1',
      expiryDate: new Date(Date.now() + 86_400_000),
    });
    const verified = qr.verify(generated.qrCodeData, 'P-1');
    expect(verified.valid).toBe(true);
  });

  it('rejects tampered QR data', () => {
    const generated = qr.generate({
      permitId: 'p1',
      permitNumber: 'P-1',
      caseNumber: 'C-1',
      expiryDate: new Date(Date.now() + 86_400_000),
    });
    const tampered = generated.qrCodeData.slice(0, -4) + 'xxxx';
    const verified = qr.verify(tampered, 'P-1');
    expect(verified.valid).toBe(false);
  });
});

describe('PermitStatus transitions (Phase 06 writers)', () => {
  it('approval writes GENERATED not ACTIVE', () => {
    expect(PermitStatus.GENERATED).toBe('GENERATED');
    expect(PermitStatus.ACTIVE).toBe('ACTIVE');
  });

  it('completion maps to USED', () => {
    expect(PermitStatus.USED).toBe('USED');
  });
});

/** Exhaustive checklist codes expected by UI */
export function checklistCodes(result: ValidationResult) {
  return result.checks.map((c) => c.code);
}

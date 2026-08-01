import {
  PermitStatus,
  TransportDocumentStatus,
} from '@prisma/client';
import { DocumentValidationService } from './document-validation.service';
import { DocumentQrService } from './document-qr.service';

describe('DocumentValidationService.canPromote', () => {
  const service = Object.create(
    DocumentValidationService.prototype,
  ) as DocumentValidationService;

  it('allows PREPARED → GENERATED when permit is ACTIVATED', () => {
    const result = service.canPromote(
      TransportDocumentStatus.PREPARED,
      PermitStatus.ACTIVATED,
    );
    expect(result.ok).toBe(true);
  });

  it('allows promotion when permit is ISSUED', () => {
    const result = service.canPromote(
      TransportDocumentStatus.PREPARED,
      PermitStatus.ISSUED,
    );
    expect(result.ok).toBe(true);
  });

  it('rejects promotion when permit is still GENERATED', () => {
    const result = service.canPromote(
      TransportDocumentStatus.PREPARED,
      PermitStatus.GENERATED,
    );
    expect(result.ok).toBe(false);
    expect(
      result.failures.some((f) => f.code === 'PERMIT_ISSUED_OR_ACTIVATED'),
    ).toBe(true);
  });

  it('rejects promotion when document is not PREPARED', () => {
    const result = service.canPromote(
      TransportDocumentStatus.GENERATED,
      PermitStatus.ACTIVATED,
    );
    expect(result.ok).toBe(false);
  });

  it('marks official statuses correctly', () => {
    expect(service.isOfficial(TransportDocumentStatus.PREPARED)).toBe(false);
    expect(service.isOfficial(TransportDocumentStatus.GENERATED)).toBe(true);
    expect(service.isOfficial(TransportDocumentStatus.VOID)).toBe(false);
  });
});

describe('DocumentQrService', () => {
  const config = { get: () => 'test-document-secret' } as never;
  const qr = new DocumentQrService(config);

  it('signs and verifies a document QR payload', () => {
    const generated = qr.generate({
      documentId: 'd1',
      documentNumber: 'TD-2026-000001',
      permitNumber: 'P-1',
      caseNumber: 'C-1',
      companyName: 'Acme',
      vehiclePlate: 'ABC-123',
      driverName: 'Driver',
      cargoName: 'Steel',
      weightTons: '20',
      origin: 'A',
      destination: 'B',
      status: 'GENERATED',
    });
    const verified = qr.verify(generated.qrCodeData, 'TD-2026-000001');
    expect(verified.valid).toBe(true);
  });

  it('rejects cancelled document status in QR', () => {
    const generated = qr.generate({
      documentId: 'd1',
      documentNumber: 'TD-2026-000001',
      permitNumber: 'P-1',
      caseNumber: 'C-1',
      companyName: 'Acme',
      vehiclePlate: 'ABC-123',
      driverName: 'Driver',
      cargoName: 'Steel',
      weightTons: '20',
      origin: 'A',
      destination: 'B',
      status: 'CANCELLED',
    });
    const verified = qr.verify(generated.qrCodeData, 'TD-2026-000001');
    expect(verified.valid).toBe(false);
  });

  it('rejects tampered QR data', () => {
    const generated = qr.generate({
      documentId: 'd1',
      documentNumber: 'TD-2026-000001',
      permitNumber: 'P-1',
      caseNumber: 'C-1',
      companyName: 'Acme',
      vehiclePlate: 'ABC-123',
      driverName: 'Driver',
      cargoName: 'Steel',
      weightTons: '20',
      origin: 'A',
      destination: 'B',
      status: 'GENERATED',
    });
    const tampered = generated.qrCodeData.slice(0, -4) + 'xxxx';
    expect(qr.verify(tampered, 'TD-2026-000001').valid).toBe(false);
  });
});

import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type DocumentQrPayload = {
  documentId: string;
  documentNumber: string;
  permitNumber: string;
  caseNumber: string;
  companyName: string;
  vehiclePlate: string;
  driverName: string;
  cargoName: string;
  weightTons: string;
  origin: string;
  destination: string;
  status: string;
  issuedAt: string;
};

@Injectable()
export class DocumentQrService {
  constructor(private readonly config: ConfigService) {}

  private secret() {
    return (
      this.config.get<string>('app.documentSigningSecret') ||
      'document-signing-secret'
    );
  }

  sign(payload: DocumentQrPayload): string {
    return createHmac('sha256', this.secret())
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  encode(payload: DocumentQrPayload, signature: string): string {
    return Buffer.from(
      JSON.stringify({ ...payload, sig: signature }),
      'utf8',
    ).toString('base64url');
  }

  decode(qrCodeData: string): (DocumentQrPayload & { sig: string }) | null {
    try {
      const raw = Buffer.from(qrCodeData, 'base64url').toString('utf8');
      const parsed = JSON.parse(raw) as DocumentQrPayload & { sig: string };
      if (!parsed?.documentNumber || !parsed?.sig) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  generate(input: Omit<DocumentQrPayload, 'issuedAt'> & { issuedAt?: Date }) {
    const issuedAt = (input.issuedAt ?? new Date()).toISOString();
    const payload: DocumentQrPayload = {
      documentId: input.documentId,
      documentNumber: input.documentNumber,
      permitNumber: input.permitNumber,
      caseNumber: input.caseNumber,
      companyName: input.companyName,
      vehiclePlate: input.vehiclePlate,
      driverName: input.driverName,
      cargoName: input.cargoName,
      weightTons: input.weightTons,
      origin: input.origin,
      destination: input.destination,
      status: input.status,
      issuedAt,
    };
    const verificationHash = this.sign(payload);
    const qrCodeData = this.encode(payload, verificationHash);
    return { payload, verificationHash, qrCodeData };
  }

  verify(qrCodeData: string, expectedDocumentNumber?: string) {
    const decoded = this.decode(qrCodeData);
    if (!decoded) {
      return { valid: false, reason: 'INVALID_QR_PAYLOAD' as const };
    }
    if (
      expectedDocumentNumber &&
      decoded.documentNumber !== expectedDocumentNumber
    ) {
      return { valid: false, reason: 'DOCUMENT_NUMBER_MISMATCH' as const };
    }
    const { sig, ...payload } = decoded;
    const expected = this.sign(payload as DocumentQrPayload);
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { valid: false, reason: 'INVALID_SIGNATURE' as const };
    }
    const terminal = ['CANCELLED', 'EXPIRED', 'VOID'];
    if (terminal.includes(payload.status)) {
      return {
        valid: false,
        reason: `DOCUMENT_${payload.status}` as const,
        payload,
      };
    }
    return { valid: true, payload };
  }
}

import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type PermitQrPayload = {
  permitId: string;
  permitNumber: string;
  caseNumber: string;
  expiryDate: string;
  issuedAt: string;
};

@Injectable()
export class PermitQrService {
  constructor(private readonly config: ConfigService) {}

  private secret() {
    return (
      this.config.get<string>('app.permitSigningSecret') ||
      'permit-signing-secret'
    );
  }

  buildPayload(input: {
    permitId: string;
    permitNumber: string;
    caseNumber: string;
    expiryDate: Date;
    issuedAt?: Date;
  }): PermitQrPayload {
    return {
      permitId: input.permitId,
      permitNumber: input.permitNumber,
      caseNumber: input.caseNumber,
      expiryDate: input.expiryDate.toISOString(),
      issuedAt: (input.issuedAt ?? new Date()).toISOString(),
    };
  }

  sign(payload: PermitQrPayload): string {
    const body = JSON.stringify(payload);
    return createHmac('sha256', this.secret()).update(body).digest('hex');
  }

  encodeQrData(payload: PermitQrPayload, signature: string): string {
    return Buffer.from(
      JSON.stringify({ ...payload, sig: signature }),
      'utf8',
    ).toString('base64url');
  }

  decodeQrData(qrCodeData: string): (PermitQrPayload & { sig: string }) | null {
    try {
      const raw = Buffer.from(qrCodeData, 'base64url').toString('utf8');
      const parsed = JSON.parse(raw) as PermitQrPayload & { sig: string };
      if (!parsed?.permitNumber || !parsed?.sig) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  verify(qrCodeData: string, expectedPermitNumber?: string) {
    const decoded = this.decodeQrData(qrCodeData);
    if (!decoded) {
      return { valid: false, reason: 'INVALID_QR_PAYLOAD' as const };
    }
    if (
      expectedPermitNumber &&
      decoded.permitNumber !== expectedPermitNumber
    ) {
      return { valid: false, reason: 'PERMIT_NUMBER_MISMATCH' as const };
    }

    const { sig, ...payload } = decoded;
    const expected = this.sign(payload as PermitQrPayload);
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { valid: false, reason: 'INVALID_SIGNATURE' as const };
    }

    if (new Date(payload.expiryDate).getTime() < Date.now()) {
      return {
        valid: false,
        reason: 'EXPIRED' as const,
        payload,
      };
    }

    return { valid: true, payload };
  }

  generate(input: {
    permitId: string;
    permitNumber: string;
    caseNumber: string;
    expiryDate: Date;
  }) {
    const issuedAt = new Date();
    const payload = this.buildPayload({ ...input, issuedAt });
    const digitalSignature = this.sign(payload);
    const qrCodeData = this.encodeQrData(payload, digitalSignature);
    return { payload, digitalSignature, qrCodeData, issuedAt };
  }
}

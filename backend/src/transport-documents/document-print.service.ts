import { Injectable, NotFoundException } from '@nestjs/common';
import { TransportDocumentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DocumentPrintService {
  constructor(private readonly prisma: PrismaService) {}

  async buildModel(documentId: string) {
    const doc = await this.prisma.transportDocument.findUnique({
      where: { id: documentId },
      include: {
        permit: true,
        transportRequest: { include: { company: true, cargoCategory: true } },
        company: true,
        vehicle: true,
        trailer: true,
        driverUser: true,
        cargoCategory: true,
        issuedBy: { select: { fullName: true } },
      },
    });
    if (!doc) throw new NotFoundException('Transport document not found');

    const official = (
      [
        TransportDocumentStatus.GENERATED,
        TransportDocumentStatus.PRINTED,
        TransportDocumentStatus.ISSUED,
        TransportDocumentStatus.IN_USE,
        TransportDocumentStatus.COMPLETED,
      ] as TransportDocumentStatus[]
    ).includes(doc.status);

    return {
      doc,
      official,
      watermark:
        doc.status === TransportDocumentStatus.PREPARED
          ? 'PREPARED / NOT OFFICIAL'
          : doc.status === TransportDocumentStatus.VOID
            ? 'VOID'
            : doc.status === TransportDocumentStatus.CANCELLED
              ? 'CANCELLED'
              : doc.status === TransportDocumentStatus.EXPIRED
                ? 'EXPIRED'
                : null,
      caseNumber:
        doc.transportRequest.caseNumber || doc.transportRequest.requestNumber,
    };
  }

  async renderHtml(documentId: string): Promise<string> {
    const { doc, official, watermark, caseNumber } = await this.buildModel(
      documentId,
    );
    const companyName = doc.company?.name ?? doc.transportRequest.company?.name ?? '—';

    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>Transport Document ${escapeHtml(doc.documentNumber)}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    body { font-family: Georgia, 'Times New Roman', serif; color: #0f172a; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
    .logo { width: 64px; height: 64px; border: 1px dashed #94a3b8; display: grid; place-items: center; font-size: 10px; color: #64748b; }
    h1 { margin: 0; font-size: 22px; }
    .sub { color: #475569; font-size: 12px; margin-top: 4px; }
    .badge { display: inline-block; border: 1px solid #334155; padding: 3px 8px; font-size: 11px; letter-spacing: 0.04em; }
    .watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: 0.1; font-size: 48px; font-weight: 700; transform: rotate(-28deg); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 20px; margin-top: 12px; }
    .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .value { font-size: 14px; font-weight: 600; margin-top: 2px; }
    .section { margin-top: 18px; }
    .section h2 { font-size: 13px; margin: 0 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    .footer { margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; font-size: 12px; }
    .box { border: 1px solid #cbd5e1; min-height: 72px; padding: 8px; }
    .qr { text-align: center; }
    .qr img { width: 120px; height: 120px; }
    .hash { font-family: monospace; font-size: 9px; word-break: break-all; color: #64748b; }
  </style>
</head>
<body>
  ${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
  <div class="header">
    <div>
      <div class="logo">LOGO</div>
      <div class="sub">National Transport Authority</div>
    </div>
    <div style="text-align:right">
      <h1>Transport Document</h1>
      <div class="sub">وثيقة النقل الرسمية</div>
      <div style="margin-top:8px"><span class="badge">${escapeHtml(doc.status)}</span>
      ${official ? '' : ' <strong>Not valid for official use</strong>'}</div>
    </div>
  </div>

  <div class="grid">
    <div><div class="label">Document number / رقم الوثيقة</div><div class="value">${escapeHtml(doc.documentNumber)}</div></div>
    <div><div class="label">Permit number / رقم التصريح</div><div class="value">${escapeHtml(doc.permit.permitNumber)}</div></div>
    <div><div class="label">Case number / رقم الحالة</div><div class="value">${escapeHtml(caseNumber)}</div></div>
    <div><div class="label">Issue date / تاريخ الإصدار</div><div class="value">${doc.issuedAt.toISOString().slice(0, 10)}</div></div>
    <div><div class="label">Permit expiry / انتهاء التصريح</div><div class="value">${doc.permit.expiryDate.toISOString().slice(0, 10)}</div></div>
    <div><div class="label">Company / الشركة</div><div class="value">${escapeHtml(companyName)}</div></div>
  </div>

  <div class="section">
    <h2>Vehicle & driver / المركبة والسائق</h2>
    <div class="grid">
      <div><div class="label">Vehicle plate</div><div class="value">${escapeHtml(doc.vehicle.plateNumber)}</div></div>
      <div><div class="label">Vehicle type</div><div class="value">${escapeHtml(doc.vehicle.vehicleType)}</div></div>
      <div><div class="label">Trailer</div><div class="value">${escapeHtml(doc.trailer?.trailerNumber ?? '—')}</div></div>
      <div><div class="label">Driver</div><div class="value">${escapeHtml(doc.driverName ?? doc.driverUser?.fullName ?? '—')}</div></div>
    </div>
  </div>

  <div class="section">
    <h2>Cargo & route / البضاعة والمسار</h2>
    <div class="grid">
      <div><div class="label">Cargo</div><div class="value">${escapeHtml(doc.cargoName)}</div></div>
      <div><div class="label">Weight (t)</div><div class="value">${escapeHtml(String(doc.weightTons))}</div></div>
      <div><div class="label">Origin / loading</div><div class="value">${escapeHtml(doc.loadingLocation ?? doc.origin)}</div></div>
      <div><div class="label">Destination / unloading</div><div class="value">${escapeHtml(doc.unloadingLocation ?? doc.destination)}</div></div>
    </div>
  </div>

  <div class="section" style="display:grid;grid-template-columns:1fr 160px;gap:20px;align-items:start">
    <div>
      <h2>Verification / التحقق</h2>
      <div class="label">Digital verification code</div>
      <div class="hash">${escapeHtml(doc.verificationHash ?? '—')}</div>
      <div class="label" style="margin-top:8px">Authorized officer</div>
      <div class="value">${escapeHtml(doc.issuedBy?.fullName ?? '—')}</div>
    </div>
    <div class="qr">
      ${
        doc.qrCodeData
          ? `<img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(doc.qrCodeData)}" alt="QR" />`
          : '<div class="box">No QR</div>'
      }
    </div>
  </div>

  <div class="footer">
    <div class="box"><div class="label">Signature</div></div>
    <div class="box"><div class="label">Official stamp</div></div>
    <div class="box"><div class="label">Footer</div><div>TCS Transport Document</div></div>
  </div>
  <script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body>
</html>`;
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

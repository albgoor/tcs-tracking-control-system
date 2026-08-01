import { Injectable, NotFoundException } from '@nestjs/common';
import { PermitStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PermitPrintService {
  constructor(private readonly prisma: PrismaService) {}

  async buildPrintModel(permitId: string) {
    const permit = await this.prisma.permit.findUnique({
      where: { id: permitId },
      include: {
        transportRequest: {
          include: {
            company: true,
            cargoCategory: true,
          },
        },
        transportDocuments: {
          include: {
            vehicle: { select: { plateNumber: true, vehicleType: true } },
            slot: {
              include: {
                driverUser: { select: { fullName: true, phone: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!permit) throw new NotFoundException('Permit not found');

    const official =
      permit.status === PermitStatus.ACTIVATED ||
      permit.status === PermitStatus.ISSUED ||
      permit.status === PermitStatus.USED;

    return {
      permit,
      official,
      watermark: official ? null : 'DRAFT / NOT VALID',
      caseNumber:
        permit.transportRequest.caseNumber ||
        permit.transportRequest.requestNumber,
    };
  }

  async renderHtml(permitId: string): Promise<string> {
    const model = await this.buildPrintModel(permitId);
    const { permit, official, watermark, caseNumber } = model;
    const docs = permit.transportDocuments
      .map(
        (d) => `
      <tr>
        <td>${escapeHtml(d.documentNumber)}</td>
        <td>${escapeHtml(d.vehicle?.plateNumber ?? '—')}</td>
        <td>${escapeHtml(d.slot?.driverUser?.fullName ?? d.driverName ?? '—')}</td>
        <td>${escapeHtml(String(d.weightTons ?? '—'))}</td>
      </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Permit ${escapeHtml(permit.permitNumber)}</title>
  <style>
    body { font-family: Georgia, 'Times New Roman', serif; margin: 40px; color: #0f172a; }
    h1 { font-size: 28px; margin: 0 0 4px; }
    .meta { color: #475569; margin-bottom: 24px; }
    .badge { display: inline-block; padding: 4px 10px; border: 1px solid #334155; border-radius: 4px; font-size: 12px; letter-spacing: 0.04em; }
    .watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: 0.12; font-size: 64px; font-weight: 700; transform: rotate(-24deg); }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 14px; }
    th { background: #f1f5f9; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; margin-top: 16px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .value { font-size: 15px; font-weight: 600; }
    @media print { body { margin: 20px; } }
  </style>
</head>
<body>
  ${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
  <h1>Transport Permit</h1>
  <div class="meta">
    <span class="badge">${escapeHtml(permit.status)}</span>
    ${official ? '' : ' <strong>Not valid for official use</strong>'}
  </div>
  <div class="grid">
    <div><div class="label">Permit number</div><div class="value">${escapeHtml(permit.permitNumber)}</div></div>
    <div><div class="label">Case</div><div class="value">${escapeHtml(caseNumber)}</div></div>
    <div><div class="label">Company</div><div class="value">${escapeHtml(permit.transportRequest.company?.name ?? '—')}</div></div>
    <div><div class="label">Cargo</div><div class="value">${escapeHtml(permit.transportRequest.cargoName)}</div></div>
    <div><div class="label">Issue date</div><div class="value">${permit.issueDate.toISOString().slice(0, 10)}</div></div>
    <div><div class="label">Expiry date</div><div class="value">${permit.expiryDate.toISOString().slice(0, 10)}</div></div>
    <div><div class="label">Origin</div><div class="value">${escapeHtml(permit.transportRequest.loadingLocation)}</div></div>
    <div><div class="label">Destination</div><div class="value">${escapeHtml(permit.transportRequest.unloadingLocation)}</div></div>
  </div>
  <h2 style="margin-top:32px;font-size:18px;">Transport documents</h2>
  <table>
    <thead><tr><th>Document</th><th>Vehicle</th><th>Driver</th><th>Weight (t)</th></tr></thead>
    <tbody>${docs || '<tr><td colspan="4">No documents yet</td></tr>'}</tbody>
  </table>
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

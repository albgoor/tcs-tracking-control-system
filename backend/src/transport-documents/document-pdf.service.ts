import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { DocumentPrintService } from './document-print.service';

@Injectable()
export class DocumentPdfService {
  constructor(private readonly print: DocumentPrintService) {}

  async renderPdf(documentId: string): Promise<Buffer> {
    const { doc, official, watermark, caseNumber } =
      await this.print.buildModel(documentId);
    const companyName =
      doc.company?.name ?? doc.transportRequest.company?.name ?? '—';

    return new Promise((resolve, reject) => {
      const pdf = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      pdf.on('data', (c) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);

      pdf.fontSize(18).text('Transport Document', { align: 'left' });
      pdf.fontSize(10).fillColor('#475569').text('National Transport Authority');
      pdf.moveDown();
      pdf.fillColor('#0f172a').fontSize(11);
      pdf.text(`Status: ${doc.status}${official ? '' : ' (NOT OFFICIAL)'}`);
      if (watermark) pdf.text(`Watermark: ${watermark}`);
      pdf.moveDown();

      const rows: Array<[string, string]> = [
        ['Document', doc.documentNumber],
        ['Permit', doc.permit.permitNumber],
        ['Case', caseNumber],
        ['Company', companyName],
        ['Vehicle', doc.vehicle.plateNumber],
        ['Trailer', doc.trailer?.trailerNumber ?? '—'],
        ['Driver', doc.driverName ?? doc.driverUser?.fullName ?? '—'],
        ['Cargo', doc.cargoName],
        ['Weight (t)', String(doc.weightTons)],
        ['Origin', doc.loadingLocation ?? doc.origin],
        ['Destination', doc.unloadingLocation ?? doc.destination],
        ['Issue date', doc.issuedAt.toISOString().slice(0, 10)],
        ['Permit expiry', doc.permit.expiryDate.toISOString().slice(0, 10)],
        ['Verification', doc.verificationHash ?? '—'],
      ];
      for (const [label, value] of rows) {
        pdf.fontSize(9).fillColor('#64748b').text(label);
        pdf.fontSize(11).fillColor('#0f172a').text(value);
        pdf.moveDown(0.4);
      }

      pdf.moveDown();
      pdf.fontSize(9).fillColor('#64748b').text('Signature / Stamp placeholders reserved for authority use.');
      pdf.end();
    });
  }
}

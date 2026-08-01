import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FilesService {
  private readonly uploadDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.uploadDir = path.resolve(
      this.config.get<string>('app.uploadDir') || './uploads',
    );
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  async saveUploadedFile(
    file: Express.Multer.File,
    uploadedById?: string,
  ) {
    const ext = path.extname(file.originalname);
    const storedName = `${randomUUID()}${ext}`;
    const storagePath = path.join(this.uploadDir, storedName);
    fs.writeFileSync(storagePath, file.buffer);

    return this.prisma.fileObject.create({
      data: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storagePath,
        uploadedById,
      },
    });
  }

  async findOne(id: string) {
    return this.prisma.fileObject.findUnique({ where: { id } });
  }
}

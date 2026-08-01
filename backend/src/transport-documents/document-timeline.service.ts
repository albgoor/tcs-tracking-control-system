import { Injectable } from '@nestjs/common';
import {
  DocumentTimelineEventType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DocumentTimelineService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: {
    documentId: string;
    eventType: DocumentTimelineEventType;
    title: string;
    body?: string;
    actorUserId?: string | null;
    metadata?: Prisma.InputJsonValue;
  }) {
    return this.prisma.transportDocumentTimelineEvent.create({
      data: {
        documentId: input.documentId,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        actorUserId: input.actorUserId ?? undefined,
        metadata: input.metadata,
      },
    });
  }

  async list(documentId: string) {
    return this.prisma.transportDocumentTimelineEvent.findMany({
      where: { documentId },
      orderBy: { createdAt: 'asc' },
      include: {
        actorUser: { select: { id: true, fullName: true, role: true } },
      },
    });
  }
}

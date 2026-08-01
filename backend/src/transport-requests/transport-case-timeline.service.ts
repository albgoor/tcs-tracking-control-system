import { Injectable } from '@nestjs/common';
import {
  CaseTimelineEventType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TransportCaseTimelineService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: {
    transportRequestId: string;
    eventType: CaseTimelineEventType;
    title: string;
    body?: string;
    actorUserId?: string | null;
    metadata?: Prisma.InputJsonValue;
    createdAt?: Date;
  }) {
    return this.prisma.transportCaseTimelineEvent.create({
      data: {
        transportRequestId: input.transportRequestId,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        actorUserId: input.actorUserId ?? undefined,
        metadata: input.metadata,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      },
    });
  }

  async list(transportRequestId: string) {
    return this.prisma.transportCaseTimelineEvent.findMany({
      where: { transportRequestId },
      orderBy: { createdAt: 'asc' },
      include: {
        actorUser: { select: { id: true, fullName: true, role: true } },
      },
    });
  }
}

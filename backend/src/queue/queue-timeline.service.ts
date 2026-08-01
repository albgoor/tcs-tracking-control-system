import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class QueueTimelineService {
  constructor(private readonly prisma: PrismaService) {}

  async listForQueueEntry(queueEntryId: string) {
    const entry = await this.prisma.queueEntry.findUnique({
      where: { id: queueEntryId },
      select: { id: true, transportRequestId: true, slotId: true },
    });
    if (!entry) throw new NotFoundException('Queue entry not found');

    return this.listFiltered(entry.transportRequestId, {
      queueEntryId: entry.id,
      slotId: entry.slotId ?? undefined,
    });
  }

  async listForSlot(slotId: string) {
    const slot = await this.prisma.requestVehicleSlot.findUnique({
      where: { id: slotId },
      select: {
        id: true,
        transportRequestId: true,
        queueEntry: { select: { id: true } },
      },
    });
    if (!slot) throw new NotFoundException('Slot not found');

    return this.listFiltered(slot.transportRequestId, {
      slotId: slot.id,
      queueEntryId: slot.queueEntry?.id,
    });
  }

  private async listFiltered(
    transportRequestId: string,
    ids: { queueEntryId?: string; slotId?: string; offerId?: string },
  ) {
    const events = await this.prisma.transportCaseTimelineEvent.findMany({
      where: { transportRequestId },
      orderBy: { createdAt: 'asc' },
      include: {
        actorUser: { select: { id: true, fullName: true, role: true } },
      },
    });

    return events.filter((e) => {
      const meta = (e.metadata ?? {}) as Record<string, unknown>;
      if (!ids.queueEntryId && !ids.slotId && !ids.offerId) return true;
      if (ids.queueEntryId && meta.queueEntryId === ids.queueEntryId) return true;
      if (ids.slotId && meta.slotId === ids.slotId) return true;
      if (ids.offerId && meta.offerId === ids.offerId) return true;
      // Include generic QUEUE_* events without metadata for the same case
      // only when they match slot/entry if metadata present; otherwise keep
      // queue-named events that have no ids (legacy NOTE with stage).
      if (
        typeof e.eventType === 'string' &&
        e.eventType.startsWith('QUEUE_') &&
        !meta.queueEntryId &&
        !meta.slotId &&
        !meta.offerId
      ) {
        return false;
      }
      if (meta.stage === 'READY_FOR_LOADING' && ids.slotId === meta.slotId) {
        return true;
      }
      return false;
    });
  }

  /** Helper for writers — metadata shape used across queue ops. */
  static meta(input: {
    queueEntryId?: string | null;
    slotId?: string | null;
    offerId?: string | null;
    vehicleId?: string | null;
    [key: string]: unknown;
  }): Prisma.InputJsonValue {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v !== undefined && v !== null) cleaned[k] = v;
    }
    return cleaned as Prisma.InputJsonValue;
  }
}

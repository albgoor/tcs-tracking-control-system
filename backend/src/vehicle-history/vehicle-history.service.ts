import { Injectable, Logger } from '@nestjs/common';
import { Prisma, VehicleHistoryEventType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type VehicleHistoryRecordInput = {
  vehicleId: string;
  eventType: VehicleHistoryEventType;
  eventTitle: string;
  eventDescription?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  transportRequestId?: string | null;
  allocationId?: string | null;
  queueEntryId?: string | null;
  permitId?: string | null;
  transportDocumentId?: string | null;
  actorUserId?: string | null;
  companyId?: string | null;
  ownerTypeSnapshot?: string | null;
  plateNumberSnapshot?: string | null;
  metadata?: Prisma.InputJsonValue;
  occurredAt?: Date;
};

@Injectable()
export class VehicleHistoryService {
  private readonly logger = new Logger(VehicleHistoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  async recordEvent(input: VehicleHistoryRecordInput) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: input.vehicleId },
      select: {
        id: true,
        plateNumber: true,
        companyId: true,
        ownerUserId: true,
      },
    });
    if (!vehicle) {
      this.logger.warn(
        `Skipping VHL ${input.eventType}: vehicle ${input.vehicleId} not found`,
      );
      return null;
    }

    const ownerTypeSnapshot =
      input.ownerTypeSnapshot ??
      (vehicle.companyId
        ? 'COMPANY'
        : vehicle.ownerUserId
          ? 'INDIVIDUAL'
          : null);

    return this.prisma.vehicleHistoryLog.create({
      data: {
        vehicleId: vehicle.id,
        plateNumberSnapshot:
          input.plateNumberSnapshot ?? vehicle.plateNumber,
        eventType: input.eventType,
        eventTitle: input.eventTitle,
        eventDescription: input.eventDescription ?? undefined,
        referenceType: input.referenceType ?? undefined,
        referenceId: input.referenceId ?? undefined,
        transportRequestId: input.transportRequestId ?? undefined,
        allocationId: input.allocationId ?? undefined,
        queueEntryId: input.queueEntryId ?? undefined,
        permitId: input.permitId ?? undefined,
        transportDocumentId: input.transportDocumentId ?? undefined,
        actorUserId: input.actorUserId ?? undefined,
        companyId: input.companyId ?? vehicle.companyId ?? undefined,
        ownerTypeSnapshot: ownerTypeSnapshot ?? undefined,
        metadata: input.metadata,
        occurredAt: input.occurredAt ?? new Date(),
      },
    });
  }

  async recordForVehicles(
    vehicleIds: Array<string | null | undefined>,
    input: Omit<VehicleHistoryRecordInput, 'vehicleId'>,
  ) {
    const unique = [
      ...new Set(vehicleIds.filter((id): id is string => Boolean(id))),
    ];
    const results = [];
    for (const vehicleId of unique) {
      results.push(await this.recordEvent({ ...input, vehicleId }));
    }
    return results;
  }

  /**
   * Fan-out to vehicles currently assigned on non-cancelled slots for a case.
   * Returns empty when no vehicles yet (e.g. PERMIT_GENERATED before allocation).
   */
  async recordForCaseVehicles(
    transportRequestId: string,
    input: Omit<
      VehicleHistoryRecordInput,
      'vehicleId' | 'transportRequestId'
    >,
  ) {
    const slots = await this.prisma.requestVehicleSlot.findMany({
      where: {
        transportRequestId,
        status: { not: 'CANCELLED' },
        vehicleId: { not: null },
      },
      select: { vehicleId: true },
    });
    return this.recordForVehicles(
      slots.map((s) => s.vehicleId),
      { ...input, transportRequestId },
    );
  }

  async listForVehicle(
    vehicleId: string,
    opts: {
      eventType?: VehicleHistoryEventType;
      page?: number;
      limit?: number;
      from?: Date;
      to?: Date;
    } = {},
  ) {
    const page = opts.page ?? 1;
    const limit = Math.min(opts.limit ?? 50, 100);
    const where: Prisma.VehicleHistoryLogWhereInput = {
      vehicleId,
      ...(opts.eventType ? { eventType: opts.eventType } : {}),
      ...(opts.from || opts.to
        ? {
            occurredAt: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.vehicleHistoryLog.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actorUser: {
            select: { id: true, fullName: true, role: true },
          },
        },
      }),
      this.prisma.vehicleHistoryLog.count({ where }),
    ]);
    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

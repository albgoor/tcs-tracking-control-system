import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  QueueEntryStatus,
  QueueOfferStatus,
  SlotStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueueConfigService } from './queue-config.service';
import { ResourceAccessService } from '../access/resource-access.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import {
  QueueOpsArchiveQueryDto,
  QueueOpsBoardQueryDto,
  QueueOpsStatsQueryDto,
} from './dto/queue-ops.dto';
import {
  csvEscape,
  expectedCallAt,
  isLongWait,
  isStuckYard,
  matchesTenantScope,
  parseRowKey,
  QueueOpsTenantScope,
  resolveCurrentStep,
  startOfUtcDay,
  waitingSecondsSince,
} from './queue-ops.helpers';

const TRANSPORT_REQUEST_BOARD_SELECT = {
  id: true,
  requestNumber: true,
  caseNumber: true,
  cargoName: true,
  vehicleType: true,
  weightTons: true,
  loadingLocation: true,
  cargoCategoryId: true,
  cargoCategory: { select: { id: true, nameEn: true, nameAr: true } },
  companyId: true,
  company: { select: { id: true, name: true } },
  queueSuspendedAt: true,
  permit: {
    select: {
      id: true,
      permitNumber: true,
      status: true,
      issueDate: true,
      expiryDate: true,
    },
  },
} satisfies Prisma.TransportRequestSelect;

@Injectable()
export class QueueOpsQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueConfig: QueueConfigService,
    private readonly access: ResourceAccessService,
  ) {}

  /** Builds the full (unpaginated, un-filtered-by-query) tenant-scoped live board rows. */
  private async buildLiveBoardRows(
    actor?: AuthUser,
  ): Promise<{ now: Date; rows: Record<string, unknown>[] }> {
    const now = new Date();
    const scope: QueueOpsTenantScope = actor
      ? this.access.queueOpsListScope(actor)
      : null;
    const ttl = await this.queueConfig.getOfferTtlMinutes();
    const longWaitMin = await this.queueConfig.getLongWaitMinutes();
    const stuckMin = await this.queueConfig.getStuckMinutes();

    const [standing, pendingOffers, activeSlots] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: {
          deletedAt: null,
          queuePositionAt: { not: null },
          ownerUserId: { not: null },
          status: 'ACTIVE',
        },
        orderBy: [{ vehicleType: 'asc' }, { queuePositionAt: 'asc' }, { id: 'asc' }],
        include: {
          ownerUser: { select: { id: true, fullName: true, phone: true } },
          company: { select: { id: true, name: true } },
          trailer: { select: { id: true, trailerNumber: true } },
        },
      }),
      this.prisma.queueOffer.findMany({
        where: { status: QueueOfferStatus.PENDING },
        include: {
          vehicle: {
            include: {
              trailer: { select: { trailerNumber: true } },
              company: { select: { id: true, name: true } },
              ownerUser: { select: { id: true, fullName: true } },
            },
          },
          driverUser: { select: { id: true, fullName: true, phone: true } },
          slot: { select: { id: true, slotIndex: true, status: true } },
          transportRequest: { select: TRANSPORT_REQUEST_BOARD_SELECT },
        },
      }),
      // Live yard only: non-terminal slot statuses. Terminal QueueEntry
      // (COMPLETED/CANCELLED/EXPIRED) belong exclusively to archive.
      this.prisma.requestVehicleSlot.findMany({
        where: {
          status: {
            in: [
              SlotStatus.PRELIMINARY,
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.READY_FOR_LOADING,
              SlotStatus.DOCUMENT_ISSUED,
            ],
          },
          transportRequest: {
            deletedAt: null,
            readyForQueue: true,
          },
          OR: [
            { queueEntry: null },
            {
              queueEntry: {
                status: {
                  notIn: [
                    QueueEntryStatus.COMPLETED,
                    QueueEntryStatus.CANCELLED,
                    QueueEntryStatus.EXPIRED,
                  ],
                },
              },
            },
          ],
        },
        include: {
          vehicle: {
            include: {
              trailer: { select: { trailerNumber: true } },
              company: { select: { id: true, name: true } },
              ownerUser: { select: { id: true, fullName: true } },
            },
          },
          driverUser: { select: { id: true, fullName: true, phone: true } },
          queueEntry: true,
          transportDocument: {
            select: {
              id: true,
              documentNumber: true,
              status: true,
              printedAt: true,
              officiallyIssuedAt: true,
            },
          },
          vehicleAllocation: {
            include: {
              trailer: { select: { trailerNumber: true } },
              allocatedBy: { select: { id: true, fullName: true } },
            },
          },
          transportRequest: { select: TRANSPORT_REQUEST_BOARD_SELECT },
        },
      }),
    ]);

    // Position maps per vehicle type for standing queue
    const positions = new Map<string, number>();
    const byType = new Map<string, typeof standing>();
    for (const v of standing) {
      const list = byType.get(v.vehicleType) ?? [];
      list.push(v);
      byType.set(v.vehicleType, list);
    }
    for (const [, list] of byType) {
      list.forEach((v, idx) => positions.set(v.id, idx + 1));
    }

    const offeredVehicleIds = new Set(pendingOffers.map((o) => o.vehicleId));
    const slottedVehicleIds = new Set(
      activeSlots.map((s) => s.vehicleId).filter(Boolean) as string[],
    );

    type Row = Record<string, unknown>;
    const rows: Row[] = [];

    for (const offer of pendingOffers) {
      const companyId =
        offer.transportRequest.companyId ?? offer.vehicle.companyId ?? null;
      const vehicleOwnerUserId = offer.vehicle.ownerUserId ?? null;
      if (
        !matchesTenantScope(scope, {
          companyId,
          vehicleOwnerUserId,
          driverUserId: offer.driverUserId,
        })
      ) {
        continue;
      }
      const waitingSince = offer.notifiedAt;
      const waitingSeconds = waitingSecondsSince(waitingSince, now);
      const pos = positions.get(offer.vehicleId) ?? null;
      const step = resolveCurrentStep({
        queueSuspended: !!offer.transportRequest.queueSuspendedAt,
        offerStatus: offer.status,
        slotStatus: offer.slot.status,
      });
      const permit = offer.transportRequest.permit;
      rows.push({
        rowKind: 'OFFER',
        id: `offer:${offer.id}`,
        transportRequestId: offer.transportRequestId,
        requestNumber: offer.transportRequest.requestNumber,
        caseNumber: offer.transportRequest.caseNumber,
        slotId: offer.slotId,
        slotIndex: offer.slot.slotIndex,
        queueEntryId: null,
        offerId: offer.id,
        queuePosition: pos,
        queueNumber: null,
        vehicleId: offer.vehicleId,
        vehicleCompanyId: offer.vehicle.companyId ?? null,
        vehicleOwnerUserId,
        plateNumber: offer.vehicle.plateNumber,
        trailerPlate:
          offer.vehicle.trailer?.trailerNumber ?? null,
        vehicleType: offer.vehicle.vehicleType,
        driver: offer.driverUser,
        company:
          offer.transportRequest.company ??
          offer.vehicle.company ??
          null,
        cargoCategory: offer.transportRequest.cargoCategory,
        cargoName: offer.transportRequest.cargoName,
        weightTons: offer.transportRequest.weightTons ?? null,
        loadingLocation: offer.transportRequest.loadingLocation ?? null,
        permitId: permit?.id ?? null,
        permitNumber: permit?.permitNumber ?? null,
        permitStatus: permit?.status ?? null,
        documentId: null,
        documentNumber: null,
        documentStatus: null,
        assignedOperatorName: null,
        waitingSince,
        waitingSeconds,
        expectedCallAt: offer.expiresAt,
        expiresAt: offer.expiresAt,
        status: 'CALLED',
        currentStep: step,
        confirmationStep: step,
        readyForLoading: false,
        queueSuspended: !!offer.transportRequest.queueSuspendedAt,
        createdAt: offer.createdAt,
        updatedAt: offer.updatedAt,
        flags: {
          longWait: isLongWait(waitingSeconds, longWaitMin),
          expiredOffer: offer.expiresAt.getTime() < now.getTime(),
          stuck: false,
          repeatCancels: (offer.vehicle as { queueCancelCount?: number })
            .queueCancelCount
            ? (offer.vehicle as { queueCancelCount: number }).queueCancelCount >=
              3
            : false,
        },
      });
    }

    for (const slot of activeSlots) {
      const companyId =
        slot.transportRequest.companyId ?? slot.vehicle?.companyId ?? null;
      const vehicleOwnerUserId = slot.vehicle?.ownerUserId ?? null;
      if (
        !matchesTenantScope(scope, {
          companyId,
          vehicleOwnerUserId,
          driverUserId: slot.driverUserId ?? null,
        })
      ) {
        continue;
      }
      const entry = slot.queueEntry;
      const waitingSince =
        entry?.calledAt ?? entry?.createdAt ?? slot.preliminaryAt ?? slot.createdAt;
      const waitingSeconds = waitingSecondsSince(waitingSince, now);
      const step = resolveCurrentStep({
        queueSuspended: !!slot.transportRequest.queueSuspendedAt,
        entryStatus: entry?.status,
        slotStatus: slot.status,
      });
      const trailerPlate =
        slot.vehicleAllocation?.trailer?.trailerNumber ??
        slot.vehicle?.trailer?.trailerNumber ??
        null;
      const permit = slot.transportRequest.permit;
      const document = slot.transportDocument;
      rows.push({
        rowKind: 'SLOT',
        id: `slot:${slot.id}`,
        transportRequestId: slot.transportRequestId,
        requestNumber: slot.transportRequest.requestNumber,
        caseNumber: slot.transportRequest.caseNumber,
        slotId: slot.id,
        slotIndex: slot.slotIndex,
        queueEntryId: entry?.id ?? null,
        offerId: null,
        queuePosition: slot.vehicleId
          ? positions.get(slot.vehicleId) ?? null
          : null,
        queueNumber: entry?.queueNumber ?? null,
        vehicleId: slot.vehicleId,
        vehicleCompanyId: slot.vehicle?.companyId ?? null,
        vehicleOwnerUserId,
        plateNumber: slot.vehicle?.plateNumber ?? null,
        trailerPlate,
        vehicleType:
          slot.vehicle?.vehicleType ?? slot.transportRequest.vehicleType,
        driver: slot.driverUser,
        company:
          slot.transportRequest.company ?? slot.vehicle?.company ?? null,
        cargoCategory: slot.transportRequest.cargoCategory,
        cargoName: slot.transportRequest.cargoName,
        weightTons: slot.transportRequest.weightTons ?? null,
        loadingLocation: slot.transportRequest.loadingLocation ?? null,
        permitId: permit?.id ?? null,
        permitNumber: permit?.permitNumber ?? null,
        permitStatus: permit?.status ?? null,
        documentId: document?.id ?? null,
        documentNumber: document?.documentNumber ?? null,
        documentStatus: document?.status ?? null,
        assignedOperatorName: slot.vehicleAllocation?.allocatedBy?.fullName ?? null,
        waitingSince,
        waitingSeconds,
        expectedCallAt: null,
        expiresAt: null,
        status: slot.status,
        currentStep: step,
        confirmationStep: step,
        readyForLoading: slot.status === SlotStatus.READY_FOR_LOADING,
        queueSuspended: !!slot.transportRequest.queueSuspendedAt,
        createdAt: slot.createdAt,
        updatedAt: slot.updatedAt,
        flags: {
          longWait: isLongWait(waitingSeconds, longWaitMin),
          expiredOffer: false,
          stuck: isStuckYard(slot.status, slot.updatedAt, stuckMin, now),
          repeatCancels: false,
        },
      });
    }

    for (const vehicle of standing) {
      if (offeredVehicleIds.has(vehicle.id) || slottedVehicleIds.has(vehicle.id)) {
        continue;
      }
      if (
        !matchesTenantScope(scope, {
          companyId: vehicle.companyId ?? null,
          vehicleOwnerUserId: vehicle.ownerUserId ?? null,
          driverUserId: vehicle.ownerUserId ?? null,
        })
      ) {
        continue;
      }
      const pos = positions.get(vehicle.id) ?? null;
      const waitingSince = vehicle.queuePositionAt;
      const waitingSeconds = waitingSecondsSince(waitingSince, now);
      rows.push({
        rowKind: 'STANDING',
        id: `standing:${vehicle.id}`,
        transportRequestId: null,
        requestNumber: null,
        caseNumber: null,
        slotId: null,
        slotIndex: null,
        queueEntryId: null,
        offerId: null,
        queuePosition: pos,
        queueNumber: null,
        vehicleId: vehicle.id,
        vehicleCompanyId: vehicle.companyId ?? null,
        vehicleOwnerUserId: vehicle.ownerUserId ?? null,
        plateNumber: vehicle.plateNumber,
        trailerPlate: vehicle.trailer?.trailerNumber ?? null,
        vehicleType: vehicle.vehicleType,
        driver: vehicle.ownerUser,
        company: vehicle.company,
        cargoCategory: null,
        cargoName: null,
        weightTons: null,
        loadingLocation: null,
        permitId: null,
        permitNumber: null,
        permitStatus: null,
        documentId: null,
        documentNumber: null,
        documentStatus: null,
        assignedOperatorName: null,
        waitingSince,
        waitingSeconds,
        expectedCallAt: expectedCallAt(pos, ttl, now),
        expiresAt: null,
        status: 'STANDING',
        currentStep: 'STANDING',
        confirmationStep: 'STANDING',
        readyForLoading: false,
        queueSuspended: false,
        createdAt: vehicle.createdAt,
        updatedAt: vehicle.updatedAt,
        flags: {
          longWait: isLongWait(waitingSeconds, longWaitMin),
          expiredOffer: false,
          stuck: false,
          repeatCancels: vehicle.queueCancelCount >= 3,
        },
      });
    }

    return { now, rows };
  }

  async getLiveBoard(query: QueueOpsBoardQueryDto = {}, actor?: AuthUser) {
    const pollSeconds = await this.queueConfig.getBoardPollSeconds();
    const { now, rows } = await this.buildLiveBoardRows(actor);
    const filtered = this.filterBoardRows(rows, query, now);

    const page = query.page && query.page > 0 ? Math.floor(query.page) : 1;
    const pageSize =
      query.pageSize && query.pageSize > 0
        ? Math.min(Math.floor(query.pageSize), 200)
        : 50;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize);

    return {
      generatedAt: now.toISOString(),
      pollSeconds,
      total,
      page,
      pageSize,
      totalPages,
      items,
      // Backward compat: previous clients read `rows` for the full list.
      rows: items,
    };
  }

  private filterBoardRows(
    rows: Record<string, unknown>[],
    query: QueueOpsBoardQueryDto,
    now: Date,
  ) {
    return rows.filter((row) => {
      // Hide suspended-case noise unless operator filters for suspended
      if (
        row.queueSuspended &&
        query.status !== 'SUSPENDED' &&
        query.status !== 'QUEUE_SUSPENDED'
      ) {
        return false;
      }
      if (query.q) {
        const q = query.q.toLowerCase();
        const hay = [
          row.plateNumber,
          row.trailerPlate,
          row.requestNumber,
          row.caseNumber,
          (row.driver as { fullName?: string } | null)?.fullName,
          (row.company as { name?: string } | null)?.name,
          row.cargoName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (query.plate) {
        const p = String(row.plateNumber ?? '').toLowerCase();
        if (!p.includes(query.plate.toLowerCase())) return false;
      }
      if (query.trailerPlate) {
        const p = String(row.trailerPlate ?? '').toLowerCase();
        if (!p.includes(query.trailerPlate.toLowerCase())) return false;
      }
      if (query.driver) {
        const d = (
          (row.driver as { fullName?: string } | null)?.fullName ?? ''
        ).toLowerCase();
        if (!d.includes(query.driver.toLowerCase())) return false;
      }
      if (query.companyId) {
        const cid = (row.company as { id?: string } | null)?.id;
        if (cid !== query.companyId) return false;
      }
      if (query.vehicleType && row.vehicleType !== query.vehicleType) {
        return false;
      }
      if (query.cargoCategoryId) {
        const cat = (row.cargoCategory as { id?: string } | null)?.id;
        if (cat !== query.cargoCategoryId) return false;
      }
      if (query.permitStatus && row.permitStatus !== query.permitStatus) {
        return false;
      }
      if (query.documentStatus && row.documentStatus !== query.documentStatus) {
        return false;
      }
      if (query.loadingLocation) {
        const loc = String(row.loadingLocation ?? '').toLowerCase();
        if (!loc.includes(query.loadingLocation.toLowerCase())) return false;
      }
      if (query.status) {
        const st = String(row.status ?? '');
        const step = String(row.currentStep ?? '');
        if (
          st !== query.status &&
          step !== query.status &&
          String(row.rowKind) !== query.status
        ) {
          return false;
        }
      }
      if (query.waitingMinMinutes != null) {
        const ws = Number(row.waitingSeconds ?? 0);
        if (ws < query.waitingMinMinutes * 60) return false;
      }
      if (query.dateFrom || query.dateTo) {
        const ws = row.waitingSince
          ? new Date(row.waitingSince as string | Date)
          : null;
        if (!ws || Number.isNaN(ws.getTime())) return false;
        if (query.dateFrom && ws < new Date(query.dateFrom)) return false;
        if (query.dateTo && ws > new Date(query.dateTo)) return false;
      }
      void now;
      return true;
    });
  }

  /** Merges an extra where-clause via AND to avoid clobbering existing keys (e.g. `transportRequest`). */
  private mergeWhere<T extends object>(
    base: T,
    extra: Record<string, unknown>,
  ): T {
    if (!extra || Object.keys(extra).length === 0) return base;
    return { AND: [base, extra] } as unknown as T;
  }

  private tenantVehicleWhere(
    scope: QueueOpsTenantScope,
  ): Prisma.VehicleWhereInput {
    if (!scope) return {};
    if (scope.companyId) return { companyId: scope.companyId };
    if (scope.ownerUserId) return { ownerUserId: scope.ownerUserId };
    return {};
  }

  /** Tenant where-clause for models with `driverUserId`, `vehicle`, and `transportRequest` relations. */
  private tenantEntityWhere(
    scope: QueueOpsTenantScope,
  ): Record<string, unknown> {
    if (!scope) return {};
    if (scope.companyId) {
      return {
        OR: [
          { transportRequest: { companyId: scope.companyId } },
          { vehicle: { companyId: scope.companyId } },
        ],
      };
    }
    const or: Record<string, unknown>[] = [];
    if (scope.driverUserId) or.push({ driverUserId: scope.driverUserId });
    if (scope.ownerUserId) {
      or.push({ vehicle: { ownerUserId: scope.ownerUserId } });
    }
    return or.length ? { OR: or } : {};
  }

  async getDashboard(actor?: AuthUser) {
    const now = new Date();
    const today = startOfUtcDay(now);
    const longWaitMin = await this.queueConfig.getLongWaitMinutes();
    const scope: QueueOpsTenantScope = actor
      ? this.access.queueOpsListScope(actor)
      : null;
    const vehicleScope = this.tenantVehicleWhere(scope);
    const entityScope = this.tenantEntityWhere(scope);

    const [
      waitingVehicles,
      calledVehicles,
      readyForLoadingCount,
      loadingVehicles,
      documentIssued,
      expiredCallsToday,
      cancelledToday,
      completedToday,
      entriesToday,
      depthByType,
      openSlots,
      filledSlots,
      preliminarySlots,
      loadingSlots,
      liveBoard,
    ] = await Promise.all([
      this.prisma.vehicle.count({
        where: this.mergeWhere(
          { deletedAt: null, queuePositionAt: { not: null } },
          vehicleScope,
        ),
      }),
      this.prisma.queueOffer.count({
        where: this.mergeWhere(
          { status: QueueOfferStatus.PENDING },
          entityScope,
        ) as Prisma.QueueOfferWhereInput,
      }),
      // Ready For Loading KPI = FINAL_CONFIRMED | DOCUMENT_ISSUED slots (not READY_FOR_LOADING).
      this.prisma.requestVehicleSlot.count({
        where: this.mergeWhere(
          {
            status: {
              in: [SlotStatus.FINAL_CONFIRMED, SlotStatus.DOCUMENT_ISSUED],
            },
          },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
      }),
      // Loading KPI = READY_FOR_LOADING slots.
      this.prisma.requestVehicleSlot.count({
        where: this.mergeWhere(
          { status: SlotStatus.READY_FOR_LOADING },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
      }),
      this.prisma.requestVehicleSlot.count({
        where: this.mergeWhere(
          { status: SlotStatus.DOCUMENT_ISSUED },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
      }),
      this.prisma.queueOffer.count({
        where: this.mergeWhere(
          { status: QueueOfferStatus.EXPIRED, respondedAt: { gte: today } },
          entityScope,
        ) as Prisma.QueueOfferWhereInput,
      }),
      this.prisma.queueEntry.count({
        where: this.mergeWhere(
          { status: QueueEntryStatus.CANCELLED, cancelledAt: { gte: today } },
          entityScope,
        ) as Prisma.QueueEntryWhereInput,
      }),
      this.prisma.queueEntry.count({
        where: this.mergeWhere(
          { status: QueueEntryStatus.COMPLETED, completedAt: { gte: today } },
          entityScope,
        ) as Prisma.QueueEntryWhereInput,
      }),
      this.prisma.queueEntry.count({
        where: this.mergeWhere(
          { createdAt: { gte: today } },
          entityScope,
        ) as Prisma.QueueEntryWhereInput,
      }),
      this.prisma.vehicle.groupBy({
        by: ['vehicleType'],
        where: this.mergeWhere(
          { deletedAt: null, queuePositionAt: { not: null } },
          vehicleScope,
        ),
        _count: { _all: true },
      }),
      this.prisma.requestVehicleSlot.count({
        where: this.mergeWhere(
          {
            transportRequest: { deletedAt: null, readyForQueue: true },
            status: { not: SlotStatus.CANCELLED },
          },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
      }),
      this.prisma.requestVehicleSlot.count({
        where: this.mergeWhere(
          {
            transportRequest: { deletedAt: null, readyForQueue: true },
            status: {
              in: [
                SlotStatus.FINAL_CONFIRMED,
                SlotStatus.READY_FOR_LOADING,
                SlotStatus.DOCUMENT_ISSUED,
              ],
            },
          },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
      }),
      this.prisma.requestVehicleSlot.findMany({
        where: this.mergeWhere(
          {
            status: {
              in: [SlotStatus.PRELIMINARY, SlotStatus.PENDING_ASSIGNMENT],
            },
            preliminaryAt: { not: null },
          },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
        select: { preliminaryAt: true, finalConfirmedAt: true, createdAt: true },
        take: 500,
      }),
      this.prisma.requestVehicleSlot.findMany({
        where: this.mergeWhere(
          {
            status: SlotStatus.READY_FOR_LOADING,
            finalConfirmedAt: { not: null },
          },
          entityScope,
        ) as Prisma.RequestVehicleSlotWhereInput,
        select: { finalConfirmedAt: true },
        take: 500,
      }),
      this.buildLiveBoardRows(actor),
    ]);

    const waitingSamples = await this.prisma.vehicle.findMany({
      where: this.mergeWhere(
        { deletedAt: null, queuePositionAt: { not: null } },
        vehicleScope,
      ),
      select: { queuePositionAt: true },
      take: 500,
    });
    const waitSecs = waitingSamples
      .map((v) => waitingSecondsSince(v.queuePositionAt, now))
      .filter((n): n is number => n != null);
    const avgWaitingSeconds =
      waitSecs.length > 0
        ? Math.round(waitSecs.reduce((a, b) => a + b, 0) / waitSecs.length)
        : 0;

    const confirmGaps = preliminarySlots
      .filter((s) => s.preliminaryAt && s.finalConfirmedAt)
      .map((s) =>
        Math.floor(
          (s.finalConfirmedAt!.getTime() - s.preliminaryAt!.getTime()) / 1000,
        ),
      );
    const avgConfirmationSeconds =
      confirmGaps.length > 0
        ? Math.round(confirmGaps.reduce((a, b) => a + b, 0) / confirmGaps.length)
        : 0;

    // Average loading duration = time slots have spent in READY_FOR_LOADING so far.
    const loadingTimes = loadingSlots
      .filter((s) => s.finalConfirmedAt)
      .map((s) =>
        Math.floor((now.getTime() - s.finalConfirmedAt!.getTime()) / 1000),
      );
    const avgLoadingSeconds =
      loadingTimes.length > 0
        ? Math.round(loadingTimes.reduce((a, b) => a + b, 0) / loadingTimes.length)
        : 0;

    const depths = depthByType.map((d) => d._count._all);
    const avgQueueLength =
      depths.length > 0
        ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 10) /
          10
        : 0;

    const utilization =
      openSlots > 0 ? Math.round((filledSlots / openSlots) * 1000) / 10 : 0;

    const longWaiting = waitSecs.filter((s) => s >= longWaitMin * 60).length;

    const activeVehicles = new Set(
      liveBoard.rows.map((r) => r.vehicleId).filter(Boolean),
    ).size;

    return {
      generatedAt: now.toISOString(),
      cards: {
        // Phase 10: 10 KPIs per locked mapping.
        waitingVehicles,
        calledVehicles,
        readyForLoading: readyForLoadingCount,
        loadingVehicles,
        todaysCompleted: completedToday,
        cancelledToday,
        expiredCalls: expiredCallsToday,
        averageWaitingSeconds: avgWaitingSeconds,
        averageLoadingSeconds: avgLoadingSeconds,
        activeVehicles,
        // Backward-compat extras.
        documentIssued,
        todaysQueueEntries: entriesToday,
        averageQueueLength: avgQueueLength,
        queueUtilizationPercent: utilization,
        averageConfirmationSeconds: avgConfirmationSeconds,
        longWaitingVehicles: longWaiting,
      },
      vehiclesByType: depthByType.map((d) => ({
        vehicleType: d.vehicleType,
        depth: d._count._all,
      })),
    };
  }

  /** Full detail for a single board row, tenant-scoped. 404s if the actor cannot see it. */
  async getRowDetail(rowKey: string, actor: AuthUser) {
    const parsed = parseRowKey(rowKey);
    if (!parsed) throw new NotFoundException('Row not found');
    const scope = this.access.queueOpsListScope(actor);

    if (parsed.kind === 'offer') {
      const offer = await this.prisma.queueOffer.findUnique({
        where: { id: parsed.id },
        include: {
          vehicle: {
            include: {
              trailer: true,
              company: { select: { id: true, name: true } },
              ownerUser: { select: { id: true, fullName: true, phone: true } },
            },
          },
          driverUser: { select: { id: true, fullName: true, phone: true } },
          slot: { select: { id: true, slotIndex: true, status: true } },
          transportRequest: { select: TRANSPORT_REQUEST_BOARD_SELECT },
        },
      });
      if (!offer) throw new NotFoundException('Row not found');
      const companyId =
        offer.transportRequest.companyId ?? offer.vehicle.companyId ?? null;
      if (
        !matchesTenantScope(scope, {
          companyId,
          vehicleOwnerUserId: offer.vehicle.ownerUserId ?? null,
          driverUserId: offer.driverUserId,
        })
      ) {
        throw new NotFoundException('Row not found');
      }
      const permit = offer.transportRequest.permit;
      return {
        rowKind: 'OFFER' as const,
        id: rowKey,
        offerId: offer.id,
        slotId: offer.slotId,
        queueEntryId: null,
        vehicleId: offer.vehicleId,
        transportRequestId: offer.transportRequestId,
        transportRequest: offer.transportRequest,
        vehicle: offer.vehicle,
        trailer: offer.vehicle.trailer,
        company:
          offer.transportRequest.company ?? offer.vehicle.company ?? null,
        driver: offer.driverUser,
        cargo: {
          name: offer.transportRequest.cargoName,
          category: offer.transportRequest.cargoCategory,
          weightTons: offer.transportRequest.weightTons,
        },
        permit: permit ?? null,
        document: null,
        queue: {
          offerId: offer.id,
          slotId: offer.slotId,
          slotIndex: offer.slot.slotIndex,
          status: offer.status,
          notifiedAt: offer.notifiedAt,
          expiresAt: offer.expiresAt,
          respondedAt: offer.respondedAt,
        },
        assignedOperatorName: null,
        createdAt: offer.createdAt,
        updatedAt: offer.updatedAt,
      };
    }

    if (parsed.kind === 'slot') {
      const slot = await this.prisma.requestVehicleSlot.findUnique({
        where: { id: parsed.id },
        include: {
          vehicle: {
            include: {
              trailer: true,
              company: { select: { id: true, name: true } },
              ownerUser: { select: { id: true, fullName: true, phone: true } },
            },
          },
          driverUser: { select: { id: true, fullName: true, phone: true } },
          queueEntry: true,
          transportDocument: true,
          vehicleAllocation: {
            include: {
              trailer: { select: { id: true, trailerNumber: true } },
              allocatedBy: { select: { id: true, fullName: true } },
              driverUser: { select: { id: true, fullName: true, phone: true } },
            },
          },
          transportRequest: { select: TRANSPORT_REQUEST_BOARD_SELECT },
        },
      });
      if (!slot) throw new NotFoundException('Row not found');
      const companyId =
        slot.transportRequest.companyId ?? slot.vehicle?.companyId ?? null;
      if (
        !matchesTenantScope(scope, {
          companyId,
          vehicleOwnerUserId: slot.vehicle?.ownerUserId ?? null,
          driverUserId: slot.driverUserId ?? null,
        })
      ) {
        throw new NotFoundException('Row not found');
      }
      const permit = slot.transportRequest.permit;
      return {
        rowKind: 'SLOT' as const,
        id: rowKey,
        offerId: null,
        slotId: slot.id,
        queueEntryId: slot.queueEntry?.id ?? null,
        vehicleId: slot.vehicleId,
        transportRequestId: slot.transportRequestId,
        transportRequest: slot.transportRequest,
        vehicle: slot.vehicle,
        trailer:
          slot.vehicleAllocation?.trailer ?? slot.vehicle?.trailer ?? null,
        company:
          slot.transportRequest.company ?? slot.vehicle?.company ?? null,
        driver: slot.driverUser,
        cargo: {
          name: slot.transportRequest.cargoName,
          category: slot.transportRequest.cargoCategory,
          weightTons: slot.transportRequest.weightTons,
        },
        permit: permit ?? null,
        document: slot.transportDocument ?? null,
        queue: {
          slotId: slot.id,
          slotIndex: slot.slotIndex,
          status: slot.status,
          queueEntry: slot.queueEntry ?? null,
          preliminaryAt: slot.preliminaryAt,
          finalConfirmedAt: slot.finalConfirmedAt,
        },
        allocation: slot.vehicleAllocation ?? null,
        assignedOperatorName:
          slot.vehicleAllocation?.allocatedBy?.fullName ?? null,
        createdAt: slot.createdAt,
        updatedAt: slot.updatedAt,
      };
    }

    // standing
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: parsed.id },
      include: {
        trailer: true,
        company: { select: { id: true, name: true } },
        ownerUser: { select: { id: true, fullName: true, phone: true } },
      },
    });
    if (!vehicle) throw new NotFoundException('Row not found');
    if (
      !matchesTenantScope(scope, {
        companyId: vehicle.companyId ?? null,
        vehicleOwnerUserId: vehicle.ownerUserId ?? null,
        driverUserId: vehicle.ownerUserId ?? null,
      })
    ) {
      throw new NotFoundException('Row not found');
    }
    return {
      rowKind: 'STANDING' as const,
      id: rowKey,
      offerId: null,
      slotId: null,
      queueEntryId: null,
      vehicleId: vehicle.id,
      transportRequestId: null,
      transportRequest: null,
      vehicle,
      trailer: vehicle.trailer,
      company: vehicle.company,
      driver: vehicle.ownerUser,
      cargo: null,
      permit: null,
      document: null,
      queue: {
        queuePositionAt: vehicle.queuePositionAt,
        queueCancelCount: vehicle.queueCancelCount,
      },
      assignedOperatorName: null,
      createdAt: vehicle.createdAt,
      updatedAt: vehicle.updatedAt,
    };
  }

  /** Audit trail for a board row's related entities (offer/slot/entry/request/vehicle). */
  async getRowAudit(rowKey: string, actor: AuthUser) {
    const detail = await this.getRowDetail(rowKey, actor);
    const entityIds = new Set<string>();
    if (detail.offerId) entityIds.add(detail.offerId);
    if (detail.slotId) entityIds.add(detail.slotId);
    if (detail.queueEntryId) entityIds.add(detail.queueEntryId);
    if (detail.transportRequestId) entityIds.add(detail.transportRequestId);
    if (detail.vehicleId) entityIds.add(detail.vehicleId);
    if (entityIds.size === 0) return [];

    const logs = await this.prisma.auditLog.findMany({
      where: { entityId: { in: [...entityIds] } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { user: { select: { fullName: true } } },
    });

    return logs.map((log) => {
      const meta = (log.metadata ?? {}) as Record<string, unknown>;
      return {
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        at: log.createdAt,
        actorName: log.user?.fullName ?? null,
        oldValue: meta.previous ?? meta.oldValue ?? meta.old ?? null,
        newValue: meta.next ?? meta.newValue ?? meta.new ?? null,
        metadata: log.metadata,
      };
    });
  }

  async getStatistics(query: QueueOpsStatsQueryDto) {
    const now = new Date();
    const from = query.from ? new Date(query.from) : startOfUtcDay(now);
    const to = query.to ? new Date(query.to) : now;

    const [entries, offers, cancellations, slots] = await Promise.all([
      this.prisma.queueEntry.findMany({
        where: { createdAt: { gte: from, lte: to } },
        select: {
          status: true,
          createdAt: true,
          calledAt: true,
          completedAt: true,
          cancelledAt: true,
          expiredAt: true,
        },
      }),
      this.prisma.queueOffer.findMany({
        where: { createdAt: { gte: from, lte: to } },
        select: { status: true, notifiedAt: true, respondedAt: true },
      }),
      this.prisma.vehicleQueueCancellation.findMany({
        where: { cancelledAt: { gte: from, lte: to } },
        select: { gapSeconds: true },
      }),
      this.prisma.requestVehicleSlot.findMany({
        where: {
          createdAt: { gte: from, lte: to },
          status: {
            in: [
              SlotStatus.FINAL_CONFIRMED,
              SlotStatus.READY_FOR_LOADING,
              SlotStatus.DOCUMENT_ISSUED,
              SlotStatus.PRELIMINARY,
            ],
          },
        },
        select: {
          preliminaryAt: true,
          finalConfirmedAt: true,
          status: true,
          vehicle: { select: { vehicleType: true } },
        },
      }),
    ]);

    const total = entries.length || 1;
    const cancelledPct =
      Math.round(
        (entries.filter((e) => e.status === QueueEntryStatus.CANCELLED).length /
          total) *
          1000,
      ) / 10;
    const expiredPct =
      Math.round(
        (entries.filter((e) => e.status === QueueEntryStatus.EXPIRED).length /
          total) *
          1000,
      ) / 10;

    const waitTimes = entries
      .filter((e) => e.calledAt)
      .map((e) =>
        Math.floor(
          (e.calledAt!.getTime() - e.createdAt.getTime()) / 1000,
        ),
      );
    const avgWaiting =
      waitTimes.length > 0
        ? Math.round(waitTimes.reduce((a, b) => a + b, 0) / waitTimes.length)
        : 0;

    const confirmTimes = slots
      .filter((s) => s.preliminaryAt && s.finalConfirmedAt)
      .map((s) =>
        Math.floor(
          (s.finalConfirmedAt!.getTime() - s.preliminaryAt!.getTime()) / 1000,
        ),
      );
    const avgConfirm =
      confirmTimes.length > 0
        ? Math.round(
            confirmTimes.reduce((a, b) => a + b, 0) / confirmTimes.length,
          )
        : 0;

    const loadingTimes = slots
      .filter((s) => s.finalConfirmedAt && s.status === SlotStatus.READY_FOR_LOADING)
      .map((s) =>
        Math.floor((now.getTime() - s.finalConfirmedAt!.getTime()) / 1000),
      );
    const avgLoading =
      loadingTimes.length > 0
        ? Math.round(
            loadingTimes.reduce((a, b) => a + b, 0) / loadingTimes.length,
          )
        : 0;

    const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      count: 0,
    }));
    for (const e of entries) {
      hourBuckets[e.createdAt.getUTCHours()].count += 1;
    }

    const typeDist = new Map<string, number>();
    for (const s of slots) {
      const t = s.vehicle?.vehicleType ?? 'UNKNOWN';
      typeDist.set(t, (typeDist.get(t) ?? 0) + 1);
    }

    const completed = entries.filter(
      (e) => e.status === QueueEntryStatus.COMPLETED,
    ).length;

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      averageWaitingSeconds: avgWaiting,
      averageConfirmationSeconds: avgConfirm,
      averageLoadingSeconds: avgLoading,
      cancelledPercentage: cancelledPct,
      expiredPercentage: expiredPct,
      dailyThroughput: completed,
      peakHours: hourBuckets,
      vehicleTypeDistribution: [...typeDist.entries()].map(
        ([vehicleType, count]) => ({ vehicleType, count }),
      ),
      offerOutcomes: {
        accepted: offers.filter((o) => o.status === QueueOfferStatus.ACCEPTED)
          .length,
        declined: offers.filter((o) => o.status === QueueOfferStatus.DECLINED)
          .length,
        expired: offers.filter((o) => o.status === QueueOfferStatus.EXPIRED)
          .length,
        skipped: offers.filter((o) => o.status === QueueOfferStatus.SKIPPED)
          .length,
      },
      averageCancelGapSeconds:
        cancellations.filter((c) => c.gapSeconds != null).length > 0
          ? Math.round(
              cancellations
                .filter((c) => c.gapSeconds != null)
                .reduce((a, c) => a + (c.gapSeconds ?? 0), 0) /
                cancellations.filter((c) => c.gapSeconds != null).length,
            )
          : 0,
    };
  }

  async getMonitoring() {
    const now = new Date();
    const longWaitMin = await this.queueConfig.getLongWaitMinutes();
    const stuckMin = await this.queueConfig.getStuckMinutes();
    const { rows } = await this.buildLiveBoardRows();
    const longWaiting = rows.filter(
      (r) => (r.flags as { longWait?: boolean })?.longWait,
    );
    const expiredOffers = rows.filter(
      (r) => (r.flags as { expiredOffer?: boolean })?.expiredOffer,
    );
    const stuck = rows.filter(
      (r) => (r.flags as { stuck?: boolean })?.stuck,
    );
    const repeatCancels = await this.prisma.vehicle.findMany({
      where: {
        deletedAt: null,
        queueCancelCount: { gte: 3 },
      },
      select: {
        id: true,
        plateNumber: true,
        queueCancelCount: true,
        lastQueueCancelAt: true,
        vehicleType: true,
      },
      take: 50,
      orderBy: { queueCancelCount: 'desc' },
    });

    const depth = await this.prisma.vehicle.groupBy({
      by: ['vehicleType'],
      where: { deletedAt: null, queuePositionAt: { not: null } },
      _count: { _all: true },
    });
    const avg =
      depth.length > 0
        ? depth.reduce((a, d) => a + d._count._all, 0) / depth.length
        : 0;
    const bottlenecks = depth
      .filter((d) => d._count._all >= Math.max(5, avg * 1.5))
      .map((d) => ({
        vehicleType: d.vehicleType as VehicleType,
        depth: d._count._all,
      }));

    const openIndividual = await this.prisma.requestVehicleSlot.count({
      where: {
        allocationSource: 'INDIVIDUAL',
        status: SlotStatus.PENDING_ASSIGNMENT,
        transportRequest: { readyForQueue: true, deletedAt: null },
      },
    });
    const standing = await this.prisma.vehicle.count({
      where: { deletedAt: null, queuePositionAt: { not: null } },
    });

    return {
      generatedAt: now.toISOString(),
      thresholds: {
        longWaitMinutes: longWaitMin,
        stuckMinutes: stuckMin,
      },
      longWaitingVehicles: longWaiting,
      expiredNotifications: expiredOffers,
      stuckVehicles: stuck,
      repeatedCancellations: repeatCancels,
      queueBottlenecks: bottlenecks,
      capacityProblems: {
        openIndividualSlots: openIndividual,
        standingVehicles: standing,
        shortage: Math.max(0, openIndividual - standing),
      },
    };
  }

  async getArchive(query: QueueOpsArchiveQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortDir = query.sortDir === 'asc' ? 'asc' : 'desc';

    const where: Prisma.QueueEntryWhereInput = {
      status: {
        in: [
          QueueEntryStatus.COMPLETED,
          QueueEntryStatus.CANCELLED,
          QueueEntryStatus.EXPIRED,
        ],
      },
    };

    if (query.status && query.status !== 'NO_RESPONSE') {
      where.status = query.status as QueueEntryStatus;
    }
    if (query.dateFrom || query.dateTo) {
      where.createdAt = {};
      if (query.dateFrom) where.createdAt.gte = new Date(query.dateFrom);
      if (query.dateTo) where.createdAt.lte = new Date(query.dateTo);
    }
    if (query.terminalDateFrom || query.terminalDateTo) {
      const from = query.terminalDateFrom
        ? new Date(query.terminalDateFrom)
        : undefined;
      const to = query.terminalDateTo
        ? new Date(query.terminalDateTo)
        : undefined;
      const stampRange = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
      where.AND = [
        ...((where.AND as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          OR: [
            { completedAt: stampRange },
            { cancelledAt: stampRange },
            { expiredAt: stampRange },
          ],
        },
      ];
    }

    const requestFilter: Prisma.TransportRequestWhereInput = {};
    if (query.companyId) requestFilter.companyId = query.companyId;
    if (query.vehicleType) {
      requestFilter.vehicleType = query.vehicleType as VehicleType;
    }
    if (query.cargo) {
      requestFilter.cargoName = {
        contains: query.cargo,
        mode: 'insensitive',
      };
    }
    if (query.caseNumber) {
      requestFilter.OR = [
        {
          caseNumber: { contains: query.caseNumber, mode: 'insensitive' },
        },
        {
          requestNumber: {
            contains: query.caseNumber,
            mode: 'insensitive',
          },
        },
      ];
    }
    if (Object.keys(requestFilter).length) {
      where.transportRequest = requestFilter;
    }

    if (query.plate) {
      where.OR = [
        ...((where.OR as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          vehicle: {
            plateNumber: { contains: query.plate, mode: 'insensitive' },
          },
        },
        {
          slot: {
            vehicle: {
              plateNumber: { contains: query.plate, mode: 'insensitive' },
            },
          },
        },
      ];
    }
    if (query.trailerPlate) {
      where.AND = [
        ...((where.AND as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          OR: [
            {
              vehicle: {
                trailer: {
                  trailerNumber: {
                    contains: query.trailerPlate,
                    mode: 'insensitive',
                  },
                },
              },
            },
            {
              slot: {
                vehicle: {
                  trailer: {
                    trailerNumber: {
                      contains: query.trailerPlate,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
          ],
        },
      ];
    }
    if (query.permitNumber) {
      where.AND = [
        ...((where.AND as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          transportRequest: {
            permit: {
              permitNumber: {
                contains: query.permitNumber,
                mode: 'insensitive',
              },
            },
          },
        },
      ];
    }
    if (query.documentNumber) {
      where.AND = [
        ...((where.AND as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          OR: [
            {
              slot: {
                transportDocument: {
                  documentNumber: {
                    contains: query.documentNumber,
                    mode: 'insensitive',
                  },
                },
              },
            },
            {
              vehicle: {
                transportDocuments: {
                  some: {
                    documentNumber: {
                      contains: query.documentNumber,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
          ],
        },
      ];
    }
    if (query.q) {
      where.OR = [
        ...((where.OR as Prisma.QueueEntryWhereInput[]) ?? []),
        {
          transportRequest: {
            requestNumber: { contains: query.q, mode: 'insensitive' },
          },
        },
        {
          transportRequest: {
            caseNumber: { contains: query.q, mode: 'insensitive' },
          },
        },
        {
          driverUser: {
            fullName: { contains: query.q, mode: 'insensitive' },
          },
        },
        {
          vehicle: {
            plateNumber: { contains: query.q, mode: 'insensitive' },
          },
        },
      ];
    }

    const orderBy: Prisma.QueueEntryOrderByWithRelationInput = {};
    if (sortBy === 'completedAt') orderBy.completedAt = sortDir;
    else if (sortBy === 'queueNumber') orderBy.queueNumber = sortDir;
    else if (sortBy === 'status') orderBy.status = sortDir;
    else orderBy.createdAt = sortDir;

    const [total, items] = await Promise.all([
      this.prisma.queueEntry.count({ where }),
      this.prisma.queueEntry.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          driverUser: { select: { id: true, fullName: true } },
          vehicle: { select: { plateNumber: true, vehicleType: true } },
          transportRequest: {
            select: {
              id: true,
              requestNumber: true,
              caseNumber: true,
              vehicleType: true,
              cargoName: true,
              company: { select: { id: true, name: true } },
              permit: { select: { permitNumber: true, status: true } },
            },
          },
          slot: {
            include: {
              vehicle: { select: { plateNumber: true, vehicleType: true } },
              transportDocument: {
                select: { documentNumber: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    // Also surface no-response offers (expired/declined/skipped without accept)
    const noResponseOffers =
      !query.status || query.status === 'NO_RESPONSE'
        ? await this.prisma.queueOffer.findMany({
            where: {
              status: {
                in: [
                  QueueOfferStatus.EXPIRED,
                  QueueOfferStatus.DECLINED,
                  QueueOfferStatus.SKIPPED,
                ],
              },
              ...(query.dateFrom || query.dateTo
                ? {
                    createdAt: {
                      ...(query.dateFrom
                        ? { gte: new Date(query.dateFrom) }
                        : {}),
                      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
                    },
                  }
                : {}),
              ...(query.plate
                ? {
                    vehicle: {
                      plateNumber: {
                        contains: query.plate,
                        mode: 'insensitive' as const,
                      },
                    },
                  }
                : {}),
              ...(query.companyId
                ? { transportRequest: { companyId: query.companyId } }
                : {}),
            },
            take: pageSize,
            orderBy: { createdAt: 'desc' },
            include: {
              vehicle: { select: { plateNumber: true, vehicleType: true } },
              driverUser: { select: { id: true, fullName: true } },
              transportRequest: {
                select: {
                  id: true,
                  requestNumber: true,
                  caseNumber: true,
                },
              },
            },
          })
        : [];

    return {
      page,
      pageSize,
      total,
      items: items.map((e) => ({
        id: e.id,
        kind: 'ENTRY' as const,
        status: e.status,
        queueNumber: e.queueNumber,
        createdAt: e.createdAt,
        calledAt: e.calledAt,
        completedAt: e.completedAt,
        cancelledAt: e.cancelledAt,
        expiredAt: e.expiredAt,
        driver: e.driverUser,
        plateNumber:
          e.vehicle?.plateNumber ?? e.slot?.vehicle?.plateNumber ?? null,
        vehicleType:
          e.vehicle?.vehicleType ??
          e.slot?.vehicle?.vehicleType ??
          e.transportRequest.vehicleType,
        cargoName: e.transportRequest.cargoName,
        permitNumber: e.transportRequest.permit?.permitNumber ?? null,
        documentNumber: e.slot?.transportDocument?.documentNumber ?? null,
        transportRequest: e.transportRequest,
      })),
      noResponse: noResponseOffers.map((o) => ({
        id: o.id,
        kind: 'NO_RESPONSE' as const,
        status: o.status,
        createdAt: o.createdAt,
        notifiedAt: o.notifiedAt,
        respondedAt: o.respondedAt,
        driver: o.driverUser,
        plateNumber: o.vehicle.plateNumber,
        vehicleType: o.vehicle.vehicleType,
        transportRequest: o.transportRequest,
      })),
    };
  }

  async exportArchiveCsv(query: QueueOpsArchiveQueryDto): Promise<string> {
    const data = await this.getArchive({
      ...query,
      page: 1,
      pageSize: 200,
    });
    const header = [
      'kind',
      'id',
      'status',
      'queueNumber',
      'plate',
      'vehicleType',
      'driver',
      'requestNumber',
      'caseNumber',
      'createdAt',
      'completedAt',
      'cancelledAt',
      'expiredAt',
    ];
    const lines = [header.join(',')];
    for (const item of data.items) {
      lines.push(
        [
          item.kind,
          item.id,
          item.status,
          item.queueNumber,
          item.plateNumber,
          item.vehicleType,
          item.driver?.fullName,
          item.transportRequest.requestNumber,
          item.transportRequest.caseNumber,
          item.createdAt?.toISOString?.() ?? item.createdAt,
          item.completedAt?.toISOString?.() ?? item.completedAt,
          item.cancelledAt?.toISOString?.() ?? item.cancelledAt,
          item.expiredAt?.toISOString?.() ?? item.expiredAt,
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    for (const item of data.noResponse) {
      lines.push(
        [
          item.kind,
          item.id,
          item.status,
          '',
          item.plateNumber,
          item.vehicleType,
          item.driver?.fullName,
          item.transportRequest.requestNumber,
          item.transportRequest.caseNumber,
          item.createdAt?.toISOString?.() ?? item.createdAt,
          '',
          '',
          '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    return lines.join('\n');
  }
}

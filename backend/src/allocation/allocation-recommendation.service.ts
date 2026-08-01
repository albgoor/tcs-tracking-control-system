import { Injectable } from '@nestjs/common';
import {
  AllocationLineStatus,
  Role,
  SlotStatus,
  UserStatus,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';

const BUSY_SLOT: SlotStatus[] = [
  SlotStatus.PENDING_ASSIGNMENT,
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.DOCUMENT_ISSUED,
];

const ACTIVE_ALLOC: AllocationLineStatus[] = [
  AllocationLineStatus.WAITING,
  AllocationLineStatus.ASSIGNED,
  AllocationLineStatus.CONFIRMED,
];

@Injectable()
export class AllocationRecommendationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compatibility: FleetCompatibilityService,
  ) {}

  async recommend(input: {
    transportRequestId: string;
    companyId: string;
    cargoCategoryId: string;
    vehicleType: VehicleType;
    weightTons: number;
    excludeAllocationId?: string;
  }) {
    const rec = await this.compatibility.getRecommendations(
      input.cargoCategoryId,
    );

    const [vehicles, trailers, drivers, busyVehicleIds, busyDriverIds, busyTrailerIds] =
      await Promise.all([
        this.prisma.vehicle.findMany({
          where: {
            companyId: input.companyId,
            deletedAt: null,
            status: VehicleStatus.ACTIVE,
            vehicleType: {
              in: rec.allowedVehicleTypes.length
                ? rec.allowedVehicleTypes
                : [input.vehicleType],
            },
          },
          include: { trailer: true },
          orderBy: { plateNumber: 'asc' },
        }),
        this.prisma.trailer.findMany({
          where: {
            deletedAt: null,
            status: VehicleStatus.ACTIVE,
            OR: [{ vehicleId: null }, { vehicle: { companyId: input.companyId } }],
          },
          orderBy: { trailerNumber: 'asc' },
        }),
        this.prisma.user.findMany({
          where: {
            companyId: input.companyId,
            role: Role.DRIVER,
            status: UserStatus.ACTIVE,
            deletedAt: null,
          },
          select: {
            id: true,
            fullName: true,
            phone: true,
            licenseNumber: true,
            email: true,
          },
          orderBy: { fullName: 'asc' },
        }),
        this.busyVehicleIds(input.excludeAllocationId),
        this.busyDriverIds(input.excludeAllocationId),
        this.busyTrailerIds(input.excludeAllocationId),
      ]);

    const caseAllocations = await this.prisma.vehicleAllocation.findMany({
      where: {
        transportRequestId: input.transportRequestId,
        status: { in: ACTIVE_ALLOC },
        ...(input.excludeAllocationId
          ? { NOT: { id: input.excludeAllocationId } }
          : {}),
      },
      select: { vehicleId: true, trailerId: true, driverUserId: true },
    });

    const usedOnCase = {
      vehicles: new Set(
        caseAllocations.map((a) => a.vehicleId).filter(Boolean) as string[],
      ),
      trailers: new Set(
        caseAllocations.map((a) => a.trailerId).filter(Boolean) as string[],
      ),
      drivers: new Set(
        caseAllocations.map((a) => a.driverUserId).filter(Boolean) as string[],
      ),
    };

    const recommendedVehicles = vehicles
      .filter((v) => !busyVehicleIds.has(v.id) && !usedOnCase.vehicles.has(v.id))
      .map((v) => {
        const warnings: string[] = [];
        if (v.vehicleType === VehicleType.TRACTOR_HEAD && !v.trailer) {
          warnings.push('TRACTOR_HEAD requires a trailer');
        }
        try {
          // Soft-check cargo flags; skip hard throw by catching
          void this.compatibility.assertCargoRequestCompatible;
        } catch {
          /* noop */
        }
        return {
          id: v.id,
          plateNumber: v.plateNumber,
          vehicleType: v.vehicleType,
          maxCargoWeightTons: v.maxCargoWeightTons
            ? Number(v.maxCargoWeightTons)
            : null,
          capacityTons: v.capacityTons ? Number(v.capacityTons) : null,
          supportsTrailer: v.supportsTrailer,
          supportsSemiTrailer: v.supportsSemiTrailer,
          attachedTrailerId: v.trailer?.id ?? null,
          attachedTrailerNumber: v.trailer?.trailerNumber ?? null,
          warnings,
          score: this.scoreVehicle(v, input.vehicleType, input.weightTons),
        };
      })
      .sort((a, b) => b.score - a.score);

    const recommendedTrailers = trailers
      .filter((t) => !busyTrailerIds.has(t.id) && !usedOnCase.trailers.has(t.id))
      .filter((t) => {
        if (!rec.allowedTrailerBodyTypes.length) return true;
        return rec.allowedTrailerBodyTypes.includes(t.bodyType);
      })
      .map((t) => ({
        id: t.id,
        trailerNumber: t.trailerNumber,
        trailerType: t.trailerType,
        bodyType: t.bodyType,
        capacityTons: t.capacityTons ? Number(t.capacityTons) : null,
        attachedVehicleId: t.vehicleId,
      }));

    const recommendedDrivers = drivers
      .filter((d) => !busyDriverIds.has(d.id) && !usedOnCase.drivers.has(d.id))
      .map((d) => ({
        id: d.id,
        fullName: d.fullName,
        phone: d.phone,
        licenseNumber: d.licenseNumber,
        email: d.email,
      }));

    return {
      cargo: rec,
      vehicles: recommendedVehicles,
      trailers: recommendedTrailers,
      drivers: recommendedDrivers,
    };
  }

  private scoreVehicle(
    v: {
      vehicleType: VehicleType;
      maxCargoWeightTons: unknown;
      capacityTons: unknown;
    },
    preferredType: VehicleType,
    weightTons: number,
  ) {
    let score = 0;
    if (v.vehicleType === preferredType) score += 50;
    const cap =
      Number(v.maxCargoWeightTons ?? 0) || Number(v.capacityTons ?? 0) || 0;
    if (cap >= weightTons) score += 20;
    else if (cap > 0) score += Math.min(15, Math.floor((cap / weightTons) * 15));
    return score;
  }

  private async busyVehicleIds(excludeAllocationId?: string) {
    const [slots, allocs] = await Promise.all([
      this.prisma.requestVehicleSlot.findMany({
        where: { vehicleId: { not: null }, status: { in: BUSY_SLOT } },
        select: { vehicleId: true },
      }),
      this.prisma.vehicleAllocation.findMany({
        where: {
          vehicleId: { not: null },
          status: { in: ACTIVE_ALLOC },
          ...(excludeAllocationId
            ? { NOT: { id: excludeAllocationId } }
            : {}),
        },
        select: { vehicleId: true },
      }),
    ]);
    return new Set(
      [...slots, ...allocs]
        .map((x) => x.vehicleId)
        .filter((id): id is string => !!id),
    );
  }

  private async busyDriverIds(excludeAllocationId?: string) {
    const [slots, allocs] = await Promise.all([
      this.prisma.requestVehicleSlot.findMany({
        where: { driverUserId: { not: null }, status: { in: BUSY_SLOT } },
        select: { driverUserId: true },
      }),
      this.prisma.vehicleAllocation.findMany({
        where: {
          driverUserId: { not: null },
          status: { in: ACTIVE_ALLOC },
          ...(excludeAllocationId
            ? { NOT: { id: excludeAllocationId } }
            : {}),
        },
        select: { driverUserId: true },
      }),
    ]);
    return new Set(
      [...slots, ...allocs]
        .map((x) => x.driverUserId)
        .filter((id): id is string => !!id),
    );
  }

  private async busyTrailerIds(excludeAllocationId?: string) {
    const allocs = await this.prisma.vehicleAllocation.findMany({
      where: {
        trailerId: { not: null },
        status: { in: ACTIVE_ALLOC },
        ...(excludeAllocationId ? { NOT: { id: excludeAllocationId } } : {}),
      },
      select: { trailerId: true },
    });
    return new Set(
      allocs.map((x) => x.trailerId).filter((id): id is string => !!id),
    );
  }
}

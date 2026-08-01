import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  AllocationLineStatus,
  CaseAllocationStatus,
  Role,
  SlotStatus,
  TransportRequestStatus,
  UserStatus,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

const BUSY_SLOT_STATUSES: SlotStatus[] = [
  SlotStatus.PENDING_ASSIGNMENT,
  SlotStatus.PRELIMINARY,
  SlotStatus.FINAL_CONFIRMED,
  SlotStatus.DOCUMENT_ISSUED,
];

const ACTIVE_ALLOCATION_STATUSES: AllocationLineStatus[] = [
  AllocationLineStatus.WAITING,
  AllocationLineStatus.ASSIGNED,
  AllocationLineStatus.CONFIRMED,
];

@Injectable()
export class AllocationValidationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compatibility: FleetCompatibilityService,
  ) {}

  assertCanMutatePlan(status: CaseAllocationStatus) {
    if (
      status === CaseAllocationStatus.CONFIRMED ||
      status === CaseAllocationStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Allocation plan is locked after confirmation',
      );
    }
  }

  assertCaseAllocatable(status: TransportRequestStatus) {
    if (
      status !== TransportRequestStatus.APPROVED &&
      status !== TransportRequestStatus.ASSIGNED
    ) {
      throw new BadRequestException(
        'Allocation is only available for APPROVED or ASSIGNED cases',
      );
    }
  }

  assertActorAccess(
    actor: AuthUser,
    companyId: string,
    allowAdminOverride = true,
  ) {
    if (actor.role === Role.ADMIN && allowAdminOverride) return;
    if (
      actor.role === Role.CONTROLLER ||
      actor.role === Role.SUPERVISOR ||
      actor.role === Role.LOGISTICS_OPERATOR
    ) {
      return;
    }
    if (actor.role === Role.TRANSPORT_COMPANY) {
      if (actor.companyId !== companyId) {
        throw new ForbiddenException('Access denied');
      }
      return;
    }
    throw new ForbiddenException('Access denied');
  }

  lineIsComplete(input: {
    vehicleId?: string | null;
    driverUserId?: string | null;
    trailerId?: string | null;
    vehicleType?: VehicleType | null;
    requiresTrailer: boolean;
  }) {
    if (!input.vehicleId || !input.driverUserId) return false;
    if (input.requiresTrailer && !input.trailerId) return false;
    return true;
  }

  requiresTrailer(vehicleType?: VehicleType | null, supportsTrailer?: boolean) {
    if (vehicleType === VehicleType.TRACTOR_HEAD) return true;
    return false;
  }

  async assertVehicleUsable(input: {
    vehicleId: string;
    caseCompanyId: string;
    cargoCategoryId: string;
    weightTons: number;
    excludeAllocationId?: string;
    excludeSlotId?: string;
    trailerId?: string | null;
  }) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: input.vehicleId, deletedAt: null },
      include: { trailer: true },
    });
    if (!vehicle || vehicle.status !== VehicleStatus.ACTIVE) {
      throw new BadRequestException('Vehicle not found or not ACTIVE');
    }
    if (vehicle.companyId !== input.caseCompanyId) {
      throw new BadRequestException('Vehicle must belong to the case company');
    }

    await this.compatibility.assertCargoRequestCompatible({
      cargoCategoryId: input.cargoCategoryId,
      vehicleType: vehicle.vehicleType,
      weightTons: input.weightTons,
      // Omit per-vehicle capacity: multi-unit plans split cargo across lines.
      hazardousCargoAllowed: vehicle.hazardousCargoAllowed,
      liquidCargoAllowed: vehicle.liquidCargoAllowed,
      refrigeratedCargoAllowed: vehicle.refrigeratedCargoAllowed,
      oversizedCargoAllowed: vehicle.oversizedCargoAllowed,
      trailerBodyType: vehicle.trailer?.bodyType ?? null,
    });

    await this.assertVehicleFree(
      input.vehicleId,
      input.excludeAllocationId,
      input.excludeSlotId,
    );

    return vehicle;
  }

  async assertTrailerUsable(input: {
    trailerId: string;
    vehicleId: string;
    vehicleType: VehicleType;
    supportsTrailer: boolean;
    supportsSemiTrailer: boolean;
    excludeAllocationId?: string;
  }) {
    const trailer = await this.prisma.trailer.findFirst({
      where: { id: input.trailerId, deletedAt: null },
    });
    if (!trailer || trailer.status !== VehicleStatus.ACTIVE) {
      throw new BadRequestException('Trailer not found or not ACTIVE');
    }

    if (trailer.vehicleId && trailer.vehicleId !== input.vehicleId) {
      throw new BadRequestException(
        'Trailer is already attached to another vehicle',
      );
    }

    this.compatibility.assertVehicleTrailerComposition(
      input.vehicleType,
      input.supportsTrailer,
      input.supportsSemiTrailer,
      {
        trailerType: trailer.trailerType,
        bodyType: trailer.bodyType,
        manufactureYear: trailer.manufactureYear,
        capacityTons: trailer.capacityTons
          ? Number(trailer.capacityTons)
          : null,
      },
    );

    await this.assertTrailerFree(input.trailerId, input.excludeAllocationId);
    return trailer;
  }

  async assertDriverUsable(input: {
    driverUserId: string;
    caseCompanyId: string;
    actor: AuthUser;
    excludeAllocationId?: string;
    excludeSlotId?: string;
  }) {
    const driver = await this.prisma.user.findFirst({
      where: { id: input.driverUserId, deletedAt: null },
    });
    if (!driver || driver.role !== Role.DRIVER) {
      throw new BadRequestException(
        driver?.role === Role.INDIVIDUAL_CARRIER
          ? 'Individual carriers cannot be assigned to company allocation lines'
          : 'Driver user not found',
      );
    }
    if (driver.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Driver is not ACTIVE');
    }
    if (
      driver.companyId !== input.caseCompanyId &&
      input.actor.role !== Role.ADMIN
    ) {
      throw new BadRequestException('Driver must belong to the case company');
    }

    await this.assertDriverFree(
      input.driverUserId,
      input.excludeAllocationId,
      input.excludeSlotId,
    );
    return driver;
  }

  assertCompositionRules(input: {
    vehicleType: VehicleType;
    supportsTrailer: boolean;
    trailerId?: string | null;
  }) {
    if (input.vehicleType === VehicleType.TRACTOR_HEAD && !input.trailerId) {
      throw new BadRequestException('TRACTOR_HEAD requires an attached trailer');
    }
    if (!input.supportsTrailer && input.trailerId) {
      throw new BadRequestException(
        `${input.vehicleType} is not configured to support an attached trailer`,
      );
    }
  }

  assertNoDuplicatesInPlan(input: {
    lines: Array<{
      id: string;
      status: AllocationLineStatus;
      vehicleId?: string | null;
      trailerId?: string | null;
      driverUserId?: string | null;
    }>;
    currentId: string;
    vehicleId?: string | null;
    trailerId?: string | null;
    driverUserId?: string | null;
  }) {
    const others = input.lines.filter(
      (l) =>
        l.id !== input.currentId &&
        l.status !== AllocationLineStatus.CANCELLED,
    );

    if (
      input.vehicleId &&
      others.some((l) => l.vehicleId === input.vehicleId)
    ) {
      throw new BadRequestException(
        'Vehicle is already used on another allocation line for this case',
      );
    }
    if (
      input.trailerId &&
      others.some((l) => l.trailerId === input.trailerId)
    ) {
      throw new BadRequestException(
        'Trailer is already used on another allocation line for this case',
      );
    }
    if (
      input.driverUserId &&
      others.some((l) => l.driverUserId === input.driverUserId)
    ) {
      throw new BadRequestException(
        'Driver is already used on another allocation line for this case',
      );
    }
  }

  private async assertVehicleFree(
    vehicleId: string,
    excludeAllocationId?: string,
    excludeSlotId?: string,
  ) {
    const slotBusy = await this.prisma.requestVehicleSlot.findFirst({
      where: {
        vehicleId,
        status: { in: BUSY_SLOT_STATUSES },
        ...(excludeSlotId ? { NOT: { id: excludeSlotId } } : {}),
      },
    });
    if (slotBusy) {
      throw new BadRequestException(
        'Vehicle is already assigned to an active transport slot',
      );
    }

    const busyAlloc = await this.prisma.vehicleAllocation.findFirst({
      where: {
        vehicleId,
        status: { in: ACTIVE_ALLOCATION_STATUSES },
        ...(excludeAllocationId ? { NOT: { id: excludeAllocationId } } : {}),
      },
    });
    if (busyAlloc) {
      throw new BadRequestException(
        'Vehicle is already used on another active allocation',
      );
    }
  }

  private async assertDriverFree(
    driverUserId: string,
    excludeAllocationId?: string,
    excludeSlotId?: string,
  ) {
    const slotBusy = await this.prisma.requestVehicleSlot.findFirst({
      where: {
        driverUserId,
        status: { in: BUSY_SLOT_STATUSES },
        ...(excludeSlotId ? { NOT: { id: excludeSlotId } } : {}),
      },
    });
    if (slotBusy) {
      throw new BadRequestException(
        'Driver already has an active transport slot',
      );
    }

    const busyAlloc = await this.prisma.vehicleAllocation.findFirst({
      where: {
        driverUserId,
        status: { in: ACTIVE_ALLOCATION_STATUSES },
        ...(excludeAllocationId ? { NOT: { id: excludeAllocationId } } : {}),
      },
    });
    if (busyAlloc) {
      throw new BadRequestException(
        'Driver is already used on another active allocation',
      );
    }
  }

  private async assertTrailerFree(
    trailerId: string,
    excludeAllocationId?: string,
  ) {
    const busyAlloc = await this.prisma.vehicleAllocation.findFirst({
      where: {
        trailerId,
        status: { in: ACTIVE_ALLOCATION_STATUSES },
        ...(excludeAllocationId ? { NOT: { id: excludeAllocationId } } : {}),
      },
    });
    if (busyAlloc) {
      throw new BadRequestException(
        'Trailer is already used on another active allocation',
      );
    }
  }
}

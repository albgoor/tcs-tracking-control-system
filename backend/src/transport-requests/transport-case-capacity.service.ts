import { Injectable } from '@nestjs/common';
import { VehicleType } from '@prisma/client';

/** Typical cargo capacity (tons) used when fleet capacity is unknown. */
const TYPICAL_CAPACITY_TONS: Record<VehicleType, number> = {
  [VehicleType.TRACTOR_HEAD]: 30,
  [VehicleType.TRUCK]: 20,
  [VehicleType.FLATBED]: 25,
  [VehicleType.TANKER]: 30,
  [VehicleType.DUMP_TRUCK]: 20,
  [VehicleType.REFRIGERATED]: 18,
};

@Injectable()
export class TransportCaseCapacityService {
  recommendVehicleCount(
    weightTons: number,
    vehicleType: VehicleType,
    fleetCapacityTons?: number | null,
  ): { recommended: number; basisCapacityTons: number } {
    const basis =
      fleetCapacityTons && Number(fleetCapacityTons) > 0
        ? Number(fleetCapacityTons)
        : TYPICAL_CAPACITY_TONS[vehicleType] ?? 20;
    const recommended = Math.max(1, Math.ceil(Number(weightTons) / basis));
    return { recommended, basisCapacityTons: basis };
  }

  typicalCapacity(vehicleType: VehicleType) {
    return TYPICAL_CAPACITY_TONS[vehicleType] ?? 20;
  }
}

import { Injectable } from '@nestjs/common';
import { VehicleType } from '@prisma/client';
import { TransportCaseCapacityService } from '../transport-requests/transport-case-capacity.service';

export type AllocationLineCapacityInput = {
  capacityTons?: number | null;
  vehicleMaxCargoWeightTons?: number | null;
  vehicleCapacityTons?: number | null;
  vehicleType?: VehicleType | null;
};

@Injectable()
export class AllocationCapacityService {
  constructor(private readonly caseCapacity: TransportCaseCapacityService) {}

  lineCapacityTons(line: AllocationLineCapacityInput): number {
    const explicit = line.capacityTons;
    if (explicit != null && Number(explicit) > 0) return Number(explicit);

    const maxCargo = line.vehicleMaxCargoWeightTons;
    if (maxCargo != null && Number(maxCargo) > 0) return Number(maxCargo);

    const vehicleCap = line.vehicleCapacityTons;
    if (vehicleCap != null && Number(vehicleCap) > 0) return Number(vehicleCap);

    if (line.vehicleType) {
      return this.caseCapacity.typicalCapacity(line.vehicleType);
    }

    return 0;
  }

  summarize(input: {
    weightTons: number;
    numberOfTrucks: number;
    companyLineCount: number;
    lines: AllocationLineCapacityInput[];
  }) {
    const companyShareTons =
      input.numberOfTrucks > 0
        ? (Number(input.weightTons) * input.companyLineCount) /
          input.numberOfTrucks
        : Number(input.weightTons);

    const allocatedCapacityTons = input.lines.reduce(
      (sum, line) => sum + this.lineCapacityTons(line),
      0,
    );

    const remainingTons = Math.max(0, companyShareTons - allocatedCapacityTons);
    const covered =
      companyShareTons <= 0
        ? allocatedCapacityTons > 0
        : allocatedCapacityTons + 1e-9 >= companyShareTons;

    return {
      cargoWeightTons: Number(input.weightTons),
      companyShareTons: Number(companyShareTons.toFixed(2)),
      allocatedCapacityTons: Number(allocatedCapacityTons.toFixed(2)),
      remainingTons: Number(remainingTons.toFixed(2)),
      covered,
      companyLineCount: input.companyLineCount,
    };
  }
}

import { BadRequestException } from '@nestjs/common';
import { TrailerType, VehicleType } from '@prisma/client';
import { AllocationCapacityService } from './allocation-capacity.service';
import { AllocationValidationService } from './allocation-validation.service';
import { TransportCaseCapacityService } from '../transport-requests/transport-case-capacity.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AllocationCapacityService', () => {
  const caseCapacity = new TransportCaseCapacityService();
  const service = new AllocationCapacityService(caseCapacity);

  it('uses explicit capacityTons first', () => {
    expect(
      service.lineCapacityTons({
        capacityTons: 40,
        vehicleMaxCargoWeightTons: 20,
        vehicleType: VehicleType.TRUCK,
      }),
    ).toBe(40);
  });

  it('falls back to typical capacity by type', () => {
    expect(
      service.lineCapacityTons({ vehicleType: VehicleType.TANKER }),
    ).toBe(30);
  });

  it('computes remaining company-share capacity', () => {
    const summary = service.summarize({
      weightTons: 100,
      numberOfTrucks: 4,
      companyLineCount: 2,
      lines: [
        { capacityTons: 20 },
        { capacityTons: 20 },
      ],
    });
    expect(summary.companyShareTons).toBe(50);
    expect(summary.allocatedCapacityTons).toBe(40);
    expect(summary.remainingTons).toBe(10);
    expect(summary.covered).toBe(false);
  });

  it('marks covered when allocated meets share', () => {
    const summary = service.summarize({
      weightTons: 60,
      numberOfTrucks: 3,
      companyLineCount: 2,
      lines: [{ capacityTons: 25 }, { capacityTons: 20 }],
    });
    expect(summary.companyShareTons).toBe(40);
    expect(summary.covered).toBe(true);
  });
});

describe('AllocationValidationService composition', () => {
  const prisma = {} as PrismaService;
  const compatibility = new FleetCompatibilityService(prisma);
  const service = new AllocationValidationService(prisma, compatibility);

  it('requires trailer for tractor head', () => {
    expect(() =>
      service.assertCompositionRules({
        vehicleType: VehicleType.TRACTOR_HEAD,
        supportsTrailer: true,
        trailerId: null,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects trailer on non-supporting vehicle', () => {
    expect(() =>
      service.assertCompositionRules({
        vehicleType: VehicleType.TANKER,
        supportsTrailer: false,
        trailerId: 't1',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects duplicate vehicle within plan', () => {
    expect(() =>
      service.assertNoDuplicatesInPlan({
        currentId: 'a2',
        vehicleId: 'v1',
        lines: [
          {
            id: 'a1',
            status: 'ASSIGNED' as never,
            vehicleId: 'v1',
            trailerId: null,
            driverUserId: 'd1',
          },
          {
            id: 'a2',
            status: 'WAITING' as never,
            vehicleId: null,
            trailerId: null,
            driverUserId: null,
          },
        ],
      }),
    ).toThrow(/Vehicle is already used/);
  });

  it('rejects truck + semi via fleet composition', () => {
    expect(() =>
      compatibility.assertVehicleTrailerComposition(
        VehicleType.TRUCK,
        true,
        false,
        {
          trailerType: TrailerType.SEMI_TRAILER,
          bodyType: 'FLATBED' as never,
          manufactureYear: 2020,
        },
      ),
    ).toThrow(BadRequestException);
  });
});

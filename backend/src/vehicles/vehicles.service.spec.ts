import { BadRequestException } from '@nestjs/common';
import { TrailerType, VehicleType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { PrismaService } from '../prisma/prisma.service';
import { VehicleHistoryService } from '../vehicle-history/vehicle-history.service';
import { VehiclesService } from './vehicles.service';

describe('VehiclesService capability defaults wiring', () => {
  const compatibility = new FleetCompatibilityService({} as PrismaService);
  const service = new VehiclesService(
    {} as PrismaService,
    {} as AuditService,
    compatibility,
    { recordEvent: jest.fn() } as unknown as VehicleHistoryService,
  );

  it('resolves tanker liquid default', () => {
    const caps = service['resolveCapabilities']({}, VehicleType.TANKER);
    expect(caps.liquidCargoAllowed).toBe(true);
    expect(caps.supportsTrailer).toBe(false);
  });

  it('rejects semi on truck via compatibility service', () => {
    expect(() =>
      compatibility.assertVehicleTrailerComposition(
        VehicleType.TRUCK,
        true,
        false,
        {
          trailerType: TrailerType.SEMI_TRAILER,
          bodyType: 'FLATBED' as never,
          manufactureYear: 2022,
        },
      ),
    ).toThrow(BadRequestException);
  });
});

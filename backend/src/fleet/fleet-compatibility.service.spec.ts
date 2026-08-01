import { BadRequestException } from '@nestjs/common';
import { TrailerType, VehicleType } from '@prisma/client';
import { FleetCompatibilityService } from './fleet-compatibility.service';
import { PrismaService } from '../prisma/prisma.service';

describe('FleetCompatibilityService', () => {
  const prisma = {
    cargoCategoryMaster: {
      findFirst: jest.fn(),
    },
  } as unknown as PrismaService;

  const service = new FleetCompatibilityService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects semi-trailer when supportsSemiTrailer is false', () => {
    expect(() =>
      service.assertVehicleTrailerComposition(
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

  it('allows tractor head with semi-trailer', () => {
    expect(() =>
      service.assertVehicleTrailerComposition(
        VehicleType.TRACTOR_HEAD,
        true,
        true,
        {
          trailerType: TrailerType.SEMI_TRAILER,
          bodyType: 'TANKER' as never,
          manufactureYear: 2020,
        },
      ),
    ).not.toThrow();
  });

  it('rejects tanker without liquid capability', () => {
    expect(() =>
      service.assertVehicleCapabilitiesConsistent({
        vehicleType: VehicleType.TANKER,
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
        manufactureYear: 2020,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects incompatible vehicle type for fuel cargo', async () => {
    (prisma.cargoCategoryMaster.findFirst as jest.Mock).mockResolvedValue({
      id: 'fuel-id',
      code: 'FUEL',
      nameEn: 'Fuel',
      nameAr: 'وقود',
      compatibilityRules: [
        {
          allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD'],
          allowedTrailerBodyTypes: ['TANKER'],
          requireHazardous: false,
          requireLiquid: true,
          requireRefrigerated: false,
          requireOversized: false,
          requireTrailerBody: false,
        },
      ],
    });

    await expect(
      service.assertCargoRequestCompatible({
        cargoCategoryId: 'fuel-id',
        vehicleType: VehicleType.FLATBED,
        weightTons: 10,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts tanker for fuel cargo', async () => {
    (prisma.cargoCategoryMaster.findFirst as jest.Mock).mockResolvedValue({
      id: 'fuel-id',
      code: 'FUEL',
      nameEn: 'Fuel',
      nameAr: 'وقود',
      compatibilityRules: [
        {
          allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD'],
          allowedTrailerBodyTypes: ['TANKER'],
          requireHazardous: false,
          requireLiquid: true,
          requireRefrigerated: false,
          requireOversized: false,
          requireTrailerBody: false,
        },
      ],
    });

    await expect(
      service.assertCargoRequestCompatible({
        cargoCategoryId: 'fuel-id',
        vehicleType: VehicleType.TANKER,
        weightTons: 10,
      }),
    ).resolves.toBeUndefined();
  });
});

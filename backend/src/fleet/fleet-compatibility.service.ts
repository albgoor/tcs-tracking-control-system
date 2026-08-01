import { BadRequestException, Injectable } from '@nestjs/common';
import {
  TrailerBodyType,
  TrailerType,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type TrailerInput = {
  trailerType: TrailerType;
  bodyType: TrailerBodyType;
  manufactureYear: number;
  capacityTons?: number | null;
};

export type VehicleCapabilityInput = {
  vehicleType: VehicleType;
  supportsTrailer: boolean;
  supportsSemiTrailer: boolean;
  hazardousCargoAllowed: boolean;
  liquidCargoAllowed: boolean;
  refrigeratedCargoAllowed: boolean;
  oversizedCargoAllowed: boolean;
  maxCargoWeightTons?: number | null;
  capacityTons?: number | null;
  manufactureYear: number;
  status?: VehicleStatus;
};

export type CargoRecommendation = {
  cargoCategoryId: string;
  code: string;
  nameEn: string;
  nameAr: string;
  allowedVehicleTypes: VehicleType[];
  allowedTrailerBodyTypes: TrailerBodyType[];
  requireHazardous: boolean;
  requireLiquid: boolean;
  requireRefrigerated: boolean;
  requireOversized: boolean;
  requireTrailerBody: boolean;
  warnings: string[];
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}

@Injectable()
export class FleetCompatibilityService {
  constructor(private readonly prisma: PrismaService) {}

  validateManufactureYear(year: number, entity: string) {
    const currentYear = new Date().getFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > currentYear) {
      throw new BadRequestException(
        `${entity} manufactureYear must be between 2000 and ${currentYear}`,
      );
    }
  }

  assertVehicleTrailerComposition(
    vehicleType: VehicleType,
    supportsTrailer: boolean,
    supportsSemiTrailer: boolean,
    trailer?: TrailerInput | null,
  ) {
    if (!trailer) {
      return;
    }

    this.validateManufactureYear(trailer.manufactureYear, 'Trailer');

    if (!supportsTrailer) {
      throw new BadRequestException(
        `${vehicleType} is not configured to support an attached trailer`,
      );
    }

    if (
      trailer.trailerType === TrailerType.SEMI_TRAILER &&
      !supportsSemiTrailer
    ) {
      throw new BadRequestException(
        'SEMI_TRAILER requires a vehicle that supports semi-trailers (typically TRACTOR_HEAD)',
      );
    }

    if (
      vehicleType === VehicleType.TRUCK &&
      trailer.trailerType === TrailerType.SEMI_TRAILER
    ) {
      throw new BadRequestException(
        'SEMI_TRAILER can only be attached to a TRACTOR_HEAD',
      );
    }

    if (
      vehicleType !== VehicleType.TRACTOR_HEAD &&
      vehicleType !== VehicleType.TRUCK
    ) {
      throw new BadRequestException(
        `${vehicleType} cannot have an attached trailer`,
      );
    }
  }

  assertVehicleCapabilitiesConsistent(input: VehicleCapabilityInput) {
    this.validateManufactureYear(input.manufactureYear, 'Vehicle');

    if (
      input.supportsSemiTrailer &&
      !input.supportsTrailer
    ) {
      throw new BadRequestException(
        'supportsSemiTrailer requires supportsTrailer to be true',
      );
    }

    if (
      input.vehicleType === VehicleType.TANKER &&
      !input.liquidCargoAllowed
    ) {
      throw new BadRequestException(
        'TANKER vehicles must allow liquid cargo',
      );
    }

    if (
      input.vehicleType === VehicleType.REFRIGERATED &&
      !input.refrigeratedCargoAllowed
    ) {
      throw new BadRequestException(
        'REFRIGERATED vehicles must allow refrigerated cargo',
      );
    }

    if (input.supportsTrailer === false && input.supportsSemiTrailer) {
      throw new BadRequestException(
        'Cannot support semi-trailer without supporting trailers',
      );
    }
  }

  async getRecommendations(
    cargoCategoryId: string,
  ): Promise<CargoRecommendation> {
    const category = await this.prisma.cargoCategoryMaster.findFirst({
      where: { id: cargoCategoryId, isActive: true },
      include: {
        compatibilityRules: { where: { isActive: true }, take: 1 },
      },
    });
    if (!category) {
      throw new BadRequestException('Cargo category not found or inactive');
    }

    const rule = category.compatibilityRules[0];
    if (!rule) {
      throw new BadRequestException(
        'No compatibility rules configured for this cargo category',
      );
    }

    const allowedVehicleTypes = asStringArray(
      rule.allowedVehicleTypes,
    ) as VehicleType[];
    const allowedTrailerBodyTypes = asStringArray(
      rule.allowedTrailerBodyTypes,
    ) as TrailerBodyType[];

    const warnings: string[] = [];
    if (rule.requireHazardous) {
      warnings.push('Hazardous cargo requires an approved hazard-capable vehicle');
    }
    if (rule.requireLiquid) {
      warnings.push('Liquid cargo requires a tanker or liquid-capable unit');
    }
    if (rule.requireRefrigerated) {
      warnings.push(
        'Refrigerated cargo requires a refrigerated vehicle or refrigerated trailer',
      );
    }
    if (rule.requireOversized) {
      warnings.push('Oversized cargo typically requires a flatbed configuration');
    }
    if (rule.requireTrailerBody) {
      warnings.push(
        'This cargo typically requires a matching trailer body type',
      );
    }

    return {
      cargoCategoryId: category.id,
      code: category.code,
      nameEn: category.nameEn,
      nameAr: category.nameAr,
      allowedVehicleTypes,
      allowedTrailerBodyTypes,
      requireHazardous: rule.requireHazardous,
      requireLiquid: rule.requireLiquid,
      requireRefrigerated: rule.requireRefrigerated,
      requireOversized: rule.requireOversized,
      requireTrailerBody: rule.requireTrailerBody,
      warnings,
    };
  }

  async assertCargoRequestCompatible(input: {
    cargoCategoryId: string;
    vehicleType: VehicleType;
    weightTons: number;
    maxCargoWeightTons?: number | null;
    capacityTons?: number | null;
    hazardousCargoAllowed?: boolean;
    liquidCargoAllowed?: boolean;
    refrigeratedCargoAllowed?: boolean;
    oversizedCargoAllowed?: boolean;
    trailerBodyType?: TrailerBodyType | null;
  }) {
    const rec = await this.getRecommendations(input.cargoCategoryId);

    if (!rec.allowedVehicleTypes.includes(input.vehicleType)) {
      throw new BadRequestException(
        `Vehicle type ${input.vehicleType} is not compatible with cargo ${rec.code}. Allowed: ${rec.allowedVehicleTypes.join(', ')}`,
      );
    }

    // Capability checks when vehicle flags are provided (assignment-time style).
    if (input.hazardousCargoAllowed !== undefined && rec.requireHazardous) {
      if (!input.hazardousCargoAllowed) {
        throw new BadRequestException(
          `Cargo ${rec.code} requires a vehicle approved for hazardous cargo`,
        );
      }
    }

    if (input.liquidCargoAllowed !== undefined && rec.requireLiquid) {
      const liquidOk =
        input.liquidCargoAllowed || input.vehicleType === VehicleType.TANKER;
      if (!liquidOk) {
        throw new BadRequestException(
          `Cargo ${rec.code} requires liquid cargo capability (tanker)`,
        );
      }
    }

    if (
      input.refrigeratedCargoAllowed !== undefined &&
      rec.requireRefrigerated
    ) {
      const fridgeOk =
        input.refrigeratedCargoAllowed ||
        input.vehicleType === VehicleType.REFRIGERATED ||
        input.trailerBodyType === TrailerBodyType.REFRIGERATED;
      if (!fridgeOk) {
        throw new BadRequestException(
          `Cargo ${rec.code} requires refrigerated vehicle or refrigerated trailer`,
        );
      }
    }

    if (input.oversizedCargoAllowed !== undefined && rec.requireOversized) {
      const oversizeOk =
        input.oversizedCargoAllowed ||
        input.vehicleType === VehicleType.FLATBED ||
        input.trailerBodyType === TrailerBodyType.FLATBED;
      if (!oversizeOk) {
        throw new BadRequestException(
          `Cargo ${rec.code} requires oversized/flatbed capability`,
        );
      }
    }

    if (rec.requireTrailerBody && input.trailerBodyType) {
      if (!rec.allowedTrailerBodyTypes.includes(input.trailerBodyType)) {
        throw new BadRequestException(
          `Trailer body ${input.trailerBodyType} is not compatible with cargo ${rec.code}`,
        );
      }
    }

    // Request-level refrigerated rule without vehicle flags: type or later trailer.
    if (
      rec.requireRefrigerated &&
      input.hazardousCargoAllowed === undefined &&
      input.vehicleType !== VehicleType.REFRIGERATED &&
      input.vehicleType !== VehicleType.TRACTOR_HEAD
    ) {
      throw new BadRequestException(
        `Cargo ${rec.code} requires REFRIGERATED or TRACTOR_HEAD (with refrigerated trailer)`,
      );
    }

    if (
      rec.requireLiquid &&
      input.liquidCargoAllowed === undefined &&
      input.vehicleType !== VehicleType.TANKER &&
      input.vehicleType !== VehicleType.TRACTOR_HEAD
    ) {
      throw new BadRequestException(
        `Cargo ${rec.code} requires TANKER or TRACTOR_HEAD (with tanker trailer)`,
      );
    }

    const capacity =
      input.maxCargoWeightTons ?? input.capacityTons ?? null;
    if (capacity !== null && capacity !== undefined) {
      if (Number(input.weightTons) > Number(capacity)) {
        throw new BadRequestException(
          `Cargo weight ${input.weightTons}t exceeds vehicle cargo capacity ${capacity}t`,
        );
      }
    }
  }
}

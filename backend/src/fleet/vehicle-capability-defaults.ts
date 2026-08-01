import { VehicleType } from '@prisma/client';

export type VehicleCapabilityDefaults = {
  supportsTrailer: boolean;
  supportsSemiTrailer: boolean;
  hazardousCargoAllowed: boolean;
  liquidCargoAllowed: boolean;
  refrigeratedCargoAllowed: boolean;
  oversizedCargoAllowed: boolean;
};

export function defaultsForVehicleType(
  vehicleType: VehicleType,
): VehicleCapabilityDefaults {
  switch (vehicleType) {
    case VehicleType.TRACTOR_HEAD:
      return {
        supportsTrailer: true,
        supportsSemiTrailer: true,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case VehicleType.TRUCK:
      return {
        supportsTrailer: true,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case VehicleType.TANKER:
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: true,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case VehicleType.REFRIGERATED:
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: true,
        oversizedCargoAllowed: false,
      };
    case VehicleType.FLATBED:
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: true,
      };
    case VehicleType.DUMP_TRUCK:
    default:
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
  }
}

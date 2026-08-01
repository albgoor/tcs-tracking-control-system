import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import {
  CaseAttachmentType,
  CompanyStatus,
  Role,
  TransportRequestStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';
import { TransportCaseCapacityService } from './transport-case-capacity.service';

const EDITABLE: TransportRequestStatus[] = [
  TransportRequestStatus.DRAFT,
  TransportRequestStatus.RETURNED_FOR_REVISION,
];

@Injectable()
export class TransportCaseValidationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compatibility: FleetCompatibilityService,
    private readonly capacity: TransportCaseCapacityService,
  ) {}

  assertEditable(status: TransportRequestStatus) {
    if (!EDITABLE.includes(status)) {
      throw new BadRequestException(
        'Transport case can only be edited while in DRAFT or RETURNED_FOR_REVISION status',
      );
    }
  }

  async assertCompanyActive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
    });
    if (!company) throw new BadRequestException('Company not found');
    if (company.status !== CompanyStatus.ACTIVE) {
      throw new BadRequestException('Company is not active');
    }
    return company;
  }

  assertDates(
    requestedDeliveryDate?: Date | string | null,
    estimatedArrivalDate?: Date | string | null,
  ) {
    if (!requestedDeliveryDate || !estimatedArrivalDate) return;
    const a = new Date(requestedDeliveryDate);
    const b = new Date(estimatedArrivalDate);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
      throw new BadRequestException('Invalid delivery or arrival date');
    }
    if (b.getTime() < a.getTime()) {
      throw new BadRequestException(
        'Estimated arrival date cannot be before requested delivery date',
      );
    }
  }

  async assertFleetCompatible(input: {
    cargoCategoryId: string;
    vehicleType: VehicleType;
    weightTons: number;
  }) {
    await this.compatibility.assertCargoRequestCompatible(input);
  }

  async assertNoDuplicate(input: {
    companyId: string;
    cargoCategoryId: string;
    pickupLocation: string;
    destination: string;
    requestedDeliveryDate?: Date | string | null;
    excludeId?: string;
  }) {
    if (!input.requestedDeliveryDate) return;

    const center = new Date(input.requestedDeliveryDate);
    if (Number.isNaN(center.getTime())) return;

    const from = new Date(center);
    from.setHours(from.getHours() - 24);
    const to = new Date(center);
    to.setHours(to.getHours() + 24);

    const clash = await this.prisma.transportRequest.findFirst({
      where: {
        deletedAt: null,
        companyId: input.companyId,
        cargoCategoryId: input.cargoCategoryId,
        pickupLocation: {
          equals: input.pickupLocation,
          mode: 'insensitive',
        },
        destination: {
          equals: input.destination,
          mode: 'insensitive',
        },
        requestedDeliveryDate: { gte: from, lte: to },
        status: {
          notIn: [
            TransportRequestStatus.CANCELLED,
            TransportRequestStatus.REJECTED,
            TransportRequestStatus.COMPLETED,
          ],
        },
        ...(input.excludeId ? { NOT: { id: input.excludeId } } : {}),
      },
      select: { id: true, caseNumber: true, requestNumber: true },
    });

    if (clash) {
      throw new BadRequestException(
        `Duplicate case detected near the same route/date (${clash.caseNumber || clash.requestNumber})`,
      );
    }
  }

  resolveVehicleCount(input: {
    weightTons: number;
    vehicleType: VehicleType;
    numberOfTrucks: number;
    vehicleCountOverridden?: boolean;
    actorRole: Role;
  }) {
    const { recommended } = this.capacity.recommendVehicleCount(
      input.weightTons,
      input.vehicleType,
    );

    const overridden = !!input.vehicleCountOverridden;
    const privileged =
      input.actorRole === Role.ADMIN ||
      input.actorRole === Role.SUPERVISOR ||
      input.actorRole === Role.CONTROLLER;

    if (overridden && !privileged) {
      throw new BadRequestException(
        'Only ADMIN, SUPERVISOR, or CONTROLLER may override recommended vehicle count',
      );
    }

    if (!overridden && input.numberOfTrucks !== recommended) {
      // Auto-correct for company users; privileged may pass override flag.
      if (!privileged) {
        return { numberOfTrucks: recommended, recommended, overridden: false };
      }
      throw new BadRequestException(
        `numberOfTrucks (${input.numberOfTrucks}) differs from recommended (${recommended}). Set vehicleCountOverridden=true to override.`,
      );
    }

    return {
      numberOfTrucks: input.numberOfTrucks,
      recommended,
      overridden,
    };
  }

  async assertReadyToSubmit(transportRequestId: string) {
    const request = await this.prisma.transportRequest.findFirst({
      where: { id: transportRequestId, deletedAt: null },
      include: {
        attachments: {
          where: {
            status: 'ACTIVE',
            documentType: CaseAttachmentType.CUSTOMS_DECLARATION,
          },
          take: 1,
        },
      },
    });
    if (!request) throw new BadRequestException('Transport case not found');

    const hasCustoms =
      !!request.customsDeclarationFileId || request.attachments.length > 0;
    if (!hasCustoms) {
      throw new BadRequestException(
        'Customs declaration attachment is required before submit',
      );
    }

    if (!request.cargoCategoryId || !request.vehicleType) {
      throw new BadRequestException('Cargo category and vehicle type are required');
    }
    if (Number(request.weightTons) <= 0) {
      throw new BadRequestException('Cargo weight must be greater than zero');
    }
    if (request.numberOfTrucks < 1) {
      throw new BadRequestException('At least one vehicle is required');
    }

    this.assertDates(
      request.requestedDeliveryDate,
      request.estimatedArrivalDate,
    );

    await this.assertFleetCompatible({
      cargoCategoryId: request.cargoCategoryId,
      vehicleType: request.vehicleType,
      weightTons: Number(request.weightTons),
    });

    return request;
  }
}

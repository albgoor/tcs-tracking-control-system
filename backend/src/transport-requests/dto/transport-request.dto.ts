import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  CaseAttachmentStatus,
  CaseAttachmentType,
  CasePriority,
  DeliveryMethod,
  TransportRequestStatus,
  VehicleType,
} from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

function toOptionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
}

export class CreateTransportRequestDto {
  @ApiPropertyOptional({
    description: 'Defaults to actor company for TRANSPORT_COMPANY',
  })
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiProperty()
  @IsString()
  cargoName: string;

  @ApiProperty({ description: 'CargoCategoryMaster id' })
  @IsUUID()
  cargoCategoryId: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  weightTons: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  hazardType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  hazardClassification?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cargoDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  packagingType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  temperatureRequirement?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  specialHandlingInstructions?: string;

  @ApiProperty()
  @IsString()
  pickupLocation: string;

  @ApiProperty()
  @IsString()
  destination: string;

  @ApiProperty()
  @IsString()
  loadingLocation: string;

  @ApiProperty()
  @IsString()
  unloadingLocation: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  locationNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  requestedDeliveryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  estimatedArrivalDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clearanceCompanyName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clearanceCompanyNumber?: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  numberOfTrucks: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  vehicleCountOverridden?: boolean;

  @ApiProperty({ enum: VehicleType })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiPropertyOptional({ enum: DeliveryMethod })
  @IsOptional()
  @IsEnum(DeliveryMethod)
  deliveryMethod?: DeliveryMethod;

  @ApiPropertyOptional({ enum: CasePriority })
  @IsOptional()
  @IsEnum(CasePriority)
  priority?: CasePriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customsDeclarationFileId?: string;
}

export class UpdateTransportRequestDto extends PartialType(
  CreateTransportRequestDto,
) {}

export class RejectRequestDto {
  @ApiProperty()
  @IsString()
  reason: string;
}

export class ReturnToDraftDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateCaseAttachmentDto {
  @ApiProperty()
  @IsUUID()
  fileId: string;

  @ApiProperty({ enum: CaseAttachmentType })
  @IsEnum(CaseAttachmentType)
  documentType: CaseAttachmentType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateCaseAttachmentDto {
  @ApiPropertyOptional({ enum: CaseAttachmentStatus })
  @IsOptional()
  @IsEnum(CaseAttachmentStatus)
  status?: CaseAttachmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class TransportCaseFilterQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  caseNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiPropertyOptional({ enum: TransportRequestStatus })
  @IsOptional()
  @IsEnum(TransportRequestStatus)
  status?: TransportRequestStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cargoCategoryId?: string;

  @ApiPropertyOptional({ enum: VehicleType })
  @IsOptional()
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  @ApiPropertyOptional({ enum: CasePriority })
  @IsOptional()
  @IsEnum(CasePriority)
  priority?: CasePriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  createdFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  createdTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deliveryFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deliveryTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  origin?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  destination?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  weightMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  weightMax?: number;
}

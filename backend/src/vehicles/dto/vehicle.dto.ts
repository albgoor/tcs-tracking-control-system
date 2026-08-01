import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  TrailerBodyType,
  TrailerType,
  VehicleStatus,
  VehicleType,
} from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const MIN_MANUFACTURE_YEAR = 2000;
const CURRENT_YEAR = new Date().getFullYear();

function toOptionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
}

export class TrailerDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  trailerNumber: string;

  @ApiProperty({ enum: TrailerType })
  @IsEnum(TrailerType)
  trailerType: TrailerType;

  @ApiProperty({ enum: TrailerBodyType })
  @IsEnum(TrailerBodyType)
  bodyType: TrailerBodyType;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capacityTons?: number;

  @ApiProperty({ minimum: MIN_MANUFACTURE_YEAR, maximum: CURRENT_YEAR })
  @Type(() => Number)
  @IsInt()
  @Min(MIN_MANUFACTURE_YEAR)
  @Max(CURRENT_YEAR)
  manufactureYear: number;

  @ApiPropertyOptional({ enum: VehicleStatus })
  @IsOptional()
  @IsEnum(VehicleStatus)
  status?: VehicleStatus;
}

export class CreateVehicleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  plateNumber: string;

  @ApiPropertyOptional({ type: TrailerDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => TrailerDto)
  trailer?: TrailerDto | null;

  @ApiProperty({ enum: VehicleType })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capacityTons?: number;

  @ApiProperty({ minimum: MIN_MANUFACTURE_YEAR, maximum: CURRENT_YEAR })
  @Type(() => Number)
  @IsInt()
  @Min(MIN_MANUFACTURE_YEAR)
  @Max(CURRENT_YEAR)
  manufactureYear: number;

  @ApiPropertyOptional({ enum: VehicleStatus })
  @IsOptional()
  @IsEnum(VehicleStatus)
  status?: VehicleStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  supportsTrailer?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  supportsSemiTrailer?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxGrossWeightTons?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxCargoWeightTons?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  hazardousCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  liquidCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  refrigeratedCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  oversizedCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  businessNotes?: string;

  @ApiPropertyOptional({ description: 'Company fleet ownership' })
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiPropertyOptional({
    description: 'Owner-operator (INDIVIDUAL_CARRIER) ownership',
  })
  @IsOptional()
  @IsUUID()
  ownerUserId?: string;
}

export class UpdateVehicleDto extends PartialType(CreateVehicleDto) {}

export class VehicleFilterQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: VehicleType })
  @IsOptional()
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  @ApiPropertyOptional({ enum: TrailerType })
  @IsOptional()
  @IsEnum(TrailerType)
  trailerType?: TrailerType;

  @ApiPropertyOptional({ enum: TrailerBodyType })
  @IsOptional()
  @IsEnum(TrailerBodyType)
  trailerBodyType?: TrailerBodyType;

  @ApiPropertyOptional({ enum: VehicleStatus })
  @IsOptional()
  @IsEnum(VehicleStatus)
  status?: VehicleStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  ownerUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  capacityMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  capacityMax?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  yearMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  yearMax?: number;

  @ApiPropertyOptional({ enum: ['AVAILABLE', 'ASSIGNED'] })
  @IsOptional()
  @IsString()
  availability?: 'AVAILABLE' | 'ASSIGNED';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  hazardousCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  liquidCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  refrigeratedCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  oversizedCargoAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toOptionalBoolean(value))
  @IsBoolean()
  supportsTrailer?: boolean;
}

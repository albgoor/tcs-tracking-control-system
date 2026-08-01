import { IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AssignCompanyVehicleDto {
  @ApiProperty()
  @IsUUID()
  slotId: string;

  @ApiProperty()
  @IsUUID()
  vehicleId: string;
}

export class VehicleQueueDto {
  @ApiProperty()
  @IsUUID()
  vehicleId: string;
}

export class JoinQueueDto {
  @ApiProperty()
  @IsUUID()
  transportRequestId: string;

  @ApiPropertyOptional({ description: 'Deprecated — use enroll + accept offer' })
  @IsOptional()
  @IsUUID()
  vehicleId?: string;
}

export class PreliminaryConfirmDto {
  @ApiProperty()
  @IsUUID()
  queueEntryId: string;
}

export class FinalConfirmDto {
  @ApiProperty()
  @IsUUID()
  slotId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReadyForLoadingDto {
  @ApiProperty()
  @IsUUID()
  slotId: string;
}

export class OverrideAllocateDto {
  @ApiProperty()
  @IsUUID()
  slotId: string;

  @ApiProperty()
  @IsUUID()
  vehicleId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  driverUserId?: string;

  @ApiProperty()
  @IsString()
  reason: string;
}

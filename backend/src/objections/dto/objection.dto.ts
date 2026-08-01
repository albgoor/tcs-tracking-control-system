import { IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateObjectionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  transportRequestId?: string;

  @ApiProperty()
  @IsString()
  subject: string;

  @ApiProperty()
  @IsString()
  description: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehiclePlate?: string;
}

export class ResolveObjectionDto {
  @ApiProperty()
  @IsString()
  resolutionNote: string;

  @ApiProperty({ enum: ['RESOLVED', 'REJECTED'] })
  @IsString()
  status: 'RESOLVED' | 'REJECTED';
}

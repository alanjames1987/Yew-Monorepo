import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsDateString,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { UserIntegrationContentStatus } from '../entities/user-integration-content.entity';

export class UserIntegrationContentReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Filter by user ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID()
  public userId?: string;

  @ApiPropertyOptional({
    description: 'Filter by user integration ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID()
  public userIntegrationId?: string;

  @ApiPropertyOptional({
    description: 'Filter by integration domain',
    example: 'gmail',
  })
  @IsOptional()
  @IsString()
  public integrationDomain?: string;

  @ApiPropertyOptional({
    description: 'Filter by content type',
    example: 'email',
  })
  @IsOptional()
  @IsString()
  public contentType?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: UserIntegrationContentStatus,
    example: UserIntegrationContentStatus.PROCESSED,
  })
  @IsOptional()
  @IsEnum(UserIntegrationContentStatus)
  public status?: UserIntegrationContentStatus;

  @ApiPropertyOptional({
    description: 'Filter by external ID',
    example: '18a4b5c6d7e8f9',
  })
  @IsOptional()
  @IsString()
  public externalId?: string;

  @ApiPropertyOptional({
    description: 'Filter by retrieved date from (ISO 8601)',
    example: '2025-10-01T00:00:00Z',
  })
  @IsOptional()
  @IsDateString()
  public retrievedAtFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter by retrieved date to (ISO 8601)',
    example: '2025-10-31T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  public retrievedAtTo?: string;
}

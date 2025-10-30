import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsObject,
  IsEnum,
  IsUUID,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { UserIntegrationStatus } from '../entities/user-integration.entity';

export class UserIntegrationReadManyQueryDTO extends BaseReadManyQueryDTO {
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
    description: 'Filter by integration ID',
    example: 'slack',
  })
  @IsOptional()
  @IsString()
  public integrationId?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: UserIntegrationStatus,
    example: UserIntegrationStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserIntegrationStatus)
  public status?: UserIntegrationStatus;
}

export class UserIntegrationCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'User ID who owns this integration',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  public userId: string;

  @ApiProperty({
    type: String,
    description: 'Integration identifier (e.g., slack, notion)',
    example: 'slack',
  })
  @IsString()
  public integrationId: string;

  @ApiProperty({
    type: String,
    description: 'Integration domain (file path or registry key)',
    example: 'integrations/slack',
  })
  @IsString()
  public integrationDomain: string;

  @ApiProperty({
    type: Object,
    description: 'Authentication credentials (access tokens, API keys, etc.)',
    example: {
      accessToken: 'xoxb-abc...',
      refreshToken: 'xyz...',
    },
  })
  @IsObject()
  public credentials: Record<string, any>;

  @ApiPropertyOptional({
    type: Object,
    description: 'User-provided configuration options',
    example: {
      channel: '#engineering',
      pollInterval: 300,
    },
  })
  @IsOptional()
  @IsObject()
  public config?: Record<string, any>;

  @ApiPropertyOptional({
    type: Object,
    description: 'Metadata (creation time, token expiry, etc.)',
    example: {
      expiresAt: '2025-10-11T10:00:00Z',
    },
  })
  @IsOptional()
  @IsObject()
  public meta?: Record<string, any>;

  @ApiPropertyOptional({
    enum: UserIntegrationStatus,
    description: 'Connection status',
    example: UserIntegrationStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserIntegrationStatus)
  public status?: UserIntegrationStatus;
}

export class UserIntegrationUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    type: String,
    description: 'Integration domain (file path or registry key)',
    example: 'integrations/slack',
  })
  @IsOptional()
  @IsString()
  public integrationDomain?: string;

  @ApiPropertyOptional({
    type: Object,
    description: 'Authentication credentials (access tokens, API keys, etc.)',
    example: {
      accessToken: 'xoxb-abc...',
      refreshToken: 'xyz...',
    },
  })
  @IsOptional()
  @IsObject()
  public credentials?: Record<string, any>;

  @ApiPropertyOptional({
    type: Object,
    description: 'User-provided configuration options',
    example: {
      channel: '#engineering',
      pollInterval: 300,
    },
  })
  @IsOptional()
  @IsObject()
  public config?: Record<string, any>;

  @ApiPropertyOptional({
    type: Object,
    description: 'Metadata (creation time, token expiry, etc.)',
    example: {
      expiresAt: '2025-10-11T10:00:00Z',
    },
  })
  @IsOptional()
  @IsObject()
  public meta?: Record<string, any>;

  @ApiPropertyOptional({
    enum: UserIntegrationStatus,
    description: 'Connection status',
    example: UserIntegrationStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserIntegrationStatus)
  public status?: UserIntegrationStatus;
}

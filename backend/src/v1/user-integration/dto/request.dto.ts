import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsObject,
  IsEnum,
  IsUUID,
  IsInt,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import {
  UserIntegrationStatus,
  UserIntegrationSyncStatus,
} from '../entities/user-integration.entity';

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
    description: 'Filter by integration domain',
    example: 'slack',
  })
  @IsOptional()
  @IsString()
  public integrationDomain?: string;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: UserIntegrationStatus,
    example: UserIntegrationStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserIntegrationStatus)
  public status?: UserIntegrationStatus;

  @ApiPropertyOptional({
    description: 'Filter by sync status',
    enum: UserIntegrationSyncStatus,
    example: UserIntegrationSyncStatus.REAUTH_REQUIRED,
  })
  @IsOptional()
  @IsEnum(UserIntegrationSyncStatus)
  public syncStatus?: UserIntegrationSyncStatus;
}

// Bull's Queue#getJobs() paginates per job-status type, not globally across
// the whole queue, so this intentionally does NOT extend
// BaseReadManyQueryDTO - inIds/ninIds/sortKey/date-range filters don't apply
// to a Bull queue and advertising them here would imply support that
// doesn't exist. Only skip/limit are honored, applied after merging and
// sorting jobs across types (see UserIntegrationService.debugReadManyTasksQueued).
export class UserIntegrationDebugReadManyTasksQueuedQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'The amount of tasks to skip.',
    type: 'integer',
    default: 0,
    minimum: 0,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  public skip? = 0;

  @ApiPropertyOptional({
    description: 'The amount of tasks to return.',
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  public limit? = 10;
}

export class UserIntegrationCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description:
      'Integration domain - the registry key used to look up the integration (e.g., slack, notion)',
    example: 'slack',
  })
  @IsString()
  public integrationDomain: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'User-supplied display label, so multiple connections of the same integration are distinguishable (e.g. several Gmail connections). Falls back to the integration catalog name if unset.',
    example: 'Support Inbox',
  })
  @IsOptional()
  @IsString()
  public name?: string;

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
    type: Number,
    description: 'How often to poll this integration (in minutes)',
    minimum: 5,
    maximum: 1440,
    example: 30,
  })
  @IsOptional()
  @IsInt()
  @Min(5, { message: 'Poll interval must be at least 5 minutes' })
  @Max(1440, { message: 'Poll interval cannot exceed 24 hours (1440 minutes)' })
  public pollIntervalMinutes?: number;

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
    nullable: true,
    description:
      'User-supplied display label. Pass null to clear it and revert to the integration catalog name.',
    example: 'Support Inbox',
  })
  @IsOptional()
  @IsString()
  public name?: string | null;

  @ApiPropertyOptional({
    type: Object,
    description:
      'Authentication credentials (access tokens, API keys, passwords, etc.)',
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
    type: Number,
    description: 'How often to poll this integration (in minutes)',
    minimum: 5,
    maximum: 1440,
    example: 30,
  })
  @IsOptional()
  @IsInt()
  @Min(5, { message: 'Poll interval must be at least 5 minutes' })
  @Max(1440, { message: 'Poll interval cannot exceed 24 hours (1440 minutes)' })
  public pollIntervalMinutes?: number;
}

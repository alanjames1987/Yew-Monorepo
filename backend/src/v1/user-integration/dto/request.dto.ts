import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsObject,
  IsEnum,
  IsIn,
  IsUUID,
  IsInt,
  IsNumber,
  IsArray,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { UserIntegrationSyncStatus } from '../entities/user-integration.entity';
import { USER_INTEGRATION_SORT_KEYS } from '../user-integration.sort';

// A querystring with exactly one `inUserIds=x` parses to a bare string, not a
// single-element array - normalize both so `@IsArray()` accepts it.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

export class UserIntegrationReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include integrations owned by these users',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIds?: string[];

  @ApiPropertyOptional({
    description: 'Leave out integrations owned by these users',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIds?: string[];

  @ApiPropertyOptional({
    description: 'Filter by integration domain',
    example: 'slack',
  })
  @IsOptional()
  @IsString()
  public integrationDomain?: string;

  @ApiPropertyOptional({
    description: 'Filter by sync status',
    enum: UserIntegrationSyncStatus,
    example: UserIntegrationSyncStatus.REAUTH_REQUIRED,
  })
  @IsOptional()
  @IsEnum(UserIntegrationSyncStatus)
  public syncStatus?: UserIntegrationSyncStatus;

  @ApiPropertyOptional({
    description:
      "Only integrations whose name, or their integration's name or domain, contains this text. Case doesn't matter.",
    example: 'gmail',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  public q?: string;

  @ApiPropertyOptional({
    description:
      "What to sort on. `name` is the name shown in the app: the integration's own name, or its integration's name when it has none. Without it, newest first.",
    enum: USER_INTEGRATION_SORT_KEYS,
  })
  @IsOptional()
  @IsIn(USER_INTEGRATION_SORT_KEYS)
  public sortKey?: string;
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
    enum: [UserIntegrationSyncStatus.ACTIVE, UserIntegrationSyncStatus.PAUSED],
    description:
      'Set the polling sync status. Only active/paused are user-settable (pause/resume); error and reauth_required are managed by the system.',
    example: UserIntegrationSyncStatus.PAUSED,
  })
  @IsOptional()
  @IsIn([UserIntegrationSyncStatus.ACTIVE, UserIntegrationSyncStatus.PAUSED])
  public syncStatus?: UserIntegrationSyncStatus;
}

import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import {
  UserIntegrationReadManyQueryDTO,
  UserIntegrationDebugReadManyTasksQueuedQueryDTO,
} from './request.dto';
import {
  UserIntegrationStatus,
  UserIntegrationSyncStatus,
} from '../entities/user-integration.entity';

export class UserIntegrationResult {
  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User integration unique identifier',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User ID who owns this integration',
  })
  public userId: string;

  @ApiProperty({
    type: String,
    example: 'slack',
    description: 'Integration identifier',
  })
  public integrationId: string;

  @ApiProperty({
    type: String,
    example: 'integrations/slack',
    description: 'Integration domain (file path or registry key)',
  })
  public integrationDomain: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Support Inbox',
    description:
      'User-supplied display label. Falls back to the integration catalog name when unset.',
  })
  public name: string | null;

  @ApiProperty({
    type: Object,
    example: { channel: '#engineering', pollInterval: 300 },
    description: 'User-provided configuration options',
  })
  public config: Record<string, any>;

  @ApiProperty({
    type: Object,
    example: { expiresAt: '2025-10-11T10:00:00Z' },
    description: 'Metadata (creation time, token expiry, etc.)',
  })
  public meta: Record<string, any>;

  @ApiProperty({
    enum: UserIntegrationStatus,
    example: UserIntegrationStatus.ACTIVE,
    description: 'Connection status',
  })
  public status: UserIntegrationStatus;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2025-01-01T00:00:00.000Z',
    description: 'When the last sync completed',
  })
  public lastSyncAt: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2025-01-01T00:15:00.000Z',
    description: 'When the next sync should occur',
  })
  public nextSyncAt: Date | null;

  @ApiProperty({
    type: Object,
    example: { historyId: '12345', cursor: 'abc123' },
    description:
      'Integration-specific sync state (cursors, tokens, last message IDs, etc.)',
  })
  public syncState: Record<string, any>;

  @ApiProperty({
    enum: UserIntegrationSyncStatus,
    example: UserIntegrationSyncStatus.ACTIVE,
    description:
      'Polling status - whether background polling is active, paused, errored, or requires re-authentication. Values: active, paused, error, REAUTH_REQUIRED',
  })
  public syncStatus: UserIntegrationSyncStatus;

  @ApiProperty({
    type: Number,
    example: 15,
    description: 'How often to poll this integration (in minutes)',
  })
  public pollIntervalMinutes: number;

  @ApiProperty({
    type: Date,
    example: '2025-01-01T00:00:00.000Z',
    description: 'User integration creation timestamp',
  })
  public createdAt: Date;

  @ApiProperty({
    type: Date,
    example: '2025-01-01T00:00:00.000Z',
    description: 'User integration last update timestamp',
  })
  public updatedAt: Date;
}

export class UserIntegrationReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationReadManyQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: UserIntegrationReadManyQueryDTO;

  @ApiProperty({
    type: [UserIntegrationResult],
    description: 'List of user integrations',
  })
  public results: UserIntegrationResult[];
}

export class UserIntegrationReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationResult,
    description: 'User integration details',
  })
  public result: UserIntegrationResult;
}

export class UserIntegrationCreateOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.createOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationResult,
    description: 'Created user integration details',
  })
  public result: UserIntegrationResult;
}

export class UserIntegrationUpdateOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.updateOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationResult,
    description: 'Updated user integration details',
  })
  public result: UserIntegrationResult;
}

export class UserIntegrationDebugReadManyPollingDueResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.debugReadManyPollingDue';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: Object,
    description: 'The hardcoded query parameters used (for transparency)',
    example: {
      syncStatus: 'active',
      rule: 'lastSyncAt IS NULL OR lastSyncAt <= NOW() - pollIntervalMinutes',
      limit: 100,
      includeCredentials: true,
    },
  })
  public query: any;

  @ApiProperty({
    type: [UserIntegrationResult],
    description: 'List of user integrations due for polling',
  })
  public results: UserIntegrationResult[];
}

export class UserIntegrationDebugTaskQueuedResult {
  @ApiProperty({
    type: String,
    example: 'integrations/ftp-123e4567-e89b-12d3-a456-426614174000-list-31e',
    description:
      'The Bull job ID (content-derived hash for follow-up tasks; same hash scheme for start tasks)',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: 'waiting',
    description:
      'Current Bull job state: waiting, active, delayed, paused, completed, or failed',
  })
  public status: string;

  @ApiProperty({
    type: String,
    example: 'list',
    description: "The task's type (start, list, download, etc.)",
  })
  public taskType: string | null;

  @ApiProperty({
    type: Object,
    example: { page: 2 },
    description: 'The task payload',
  })
  public payload: Record<string, any> | null;

  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User integration this task belongs to',
  })
  public userIntegrationId: string | null;

  @ApiProperty({
    type: String,
    example: 'integrations/ftp',
    description: 'Integration domain this task belongs to',
  })
  public integrationDomain: string | null;

  @ApiProperty({
    type: Number,
    example: 3,
    description: 'Bull priority (lower runs first)',
  })
  public priority: number | null;

  @ApiProperty({
    type: Number,
    example: 0,
    description: 'How many times this job has been attempted so far',
  })
  public attemptsMade: number;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2025-01-01T00:00:00.000Z',
    description: 'When the job was created/enqueued',
  })
  public createdAt: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2025-01-01T00:00:01.000Z',
    description: 'When the job started processing (null if not yet started)',
  })
  public processedAt: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2025-01-01T00:00:02.000Z',
    description:
      'When the job finished, successfully or not (null if still in flight)',
  })
  public finishedAt: Date | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Error message from the most recent failed attempt, if any',
  })
  public failedReason: string | null;
}

export class UserIntegrationDebugReadManyTasksQueuedResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegration.debugReadManyTasksQueued';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationDebugReadManyTasksQueuedQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: UserIntegrationDebugReadManyTasksQueuedQueryDTO;

  @ApiProperty({
    type: [UserIntegrationDebugTaskQueuedResult],
    description: 'Page of tasks currently sitting in the Bull queue',
  })
  public results: UserIntegrationDebugTaskQueuedResult[];
}

export class UserIntegrationReauthUrlResponseDTO {
  @ApiProperty({
    type: String,
    description: 'OAuth authorization URL for re-authentication',
    example:
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=...&state=...',
  })
  public url: string;

  constructor(config: { url: string }) {
    this.url = config.url;
  }
}

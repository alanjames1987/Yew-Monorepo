import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { UserIntegrationReadManyQueryDTO } from './request.dto';
import { UserIntegrationSyncStatus } from '../entities/user-integration.entity';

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
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Organization this integration is shared with',
  })
  public organizationId: string;

  @ApiProperty({
    type: String,
    example: 'slack',
    description:
      'Integration domain - the registry key used to look up the integration',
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
    example: {
      serverUrl: 'https://jellyfin.example.com',
      ocrThreads: '2',
    },
    description:
      'Stored credential values for prefilling the settings form. Fail closed: only fields declared in the integration manifest controlFlow are included (undeclared keys such as OAuth tokens never are). Redacted fields (type "password" or "redacted": true) are omitted entirely - see `redacted`.',
  })
  public credentials: Record<string, any>;

  @ApiProperty({
    type: [String],
    example: ['apiKey'],
    description:
      'Names of redacted fields (type "password" or "redacted": true) that hold a stored value. They are never included in `credentials`; the UI uses this list to mark them as saved.',
  })
  public redacted: string[];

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

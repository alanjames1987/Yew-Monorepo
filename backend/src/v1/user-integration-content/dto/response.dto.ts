import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { UserIntegrationContentReadManyQueryDTO } from './request.dto';
import { UserIntegrationContentStatus } from '../entities/user-integration-content.entity';

export class UserIntegrationContentResult {
  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Content unique identifier',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User ID who owns this content',
  })
  public userId: string;

  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User integration ID that retrieved this content',
  })
  public userIntegrationId: string;

  @ApiProperty({
    type: String,
    example: 'gmail',
    description: 'Integration domain (source)',
  })
  public integrationDomain: string;

  @ApiProperty({
    type: String,
    example: 'email',
    description: 'Content type',
  })
  public contentType: string;

  @ApiProperty({
    type: Object,
    example: {
      from: 'sender@example.com',
      to: 'user@example.com',
      subject: 'Test Email',
      bodyText: 'Email content...',
    },
    description: 'The actual content data',
  })
  public content: Record<string, any>;

  @ApiProperty({
    type: Object,
    example: {
      messageId: '<msg123@gmail.com>',
      hasAttachments: false,
    },
    description: 'Additional content metadata',
  })
  public contentMetadata: Record<string, any>;

  @ApiProperty({
    type: Number,
    example: 1024,
    description: 'Content size in bytes',
    nullable: true,
  })
  public contentSize: number | null;

  @ApiProperty({
    type: String,
    example: null,
    description: 'S3 storage key for external content (null in V1)',
    nullable: true,
  })
  public contentStorageKey: string | null;

  @ApiProperty({
    type: Boolean,
    example: false,
    description: 'Whether content is stored externally',
  })
  public isExternalContent: boolean;

  @ApiProperty({
    type: String,
    example: null,
    description: 'Content checksum for verification (null in V1)',
    nullable: true,
  })
  public contentChecksum: string | null;

  @ApiProperty({
    type: String,
    example: '18a4b5c6d7e8f9',
    description: 'External system ID',
    nullable: true,
  })
  public externalId: string | null;

  @ApiProperty({
    type: Date,
    example: '2025-10-10T09:30:00Z',
    description: 'When content was created in external system',
    nullable: true,
  })
  public externalTimestamp: Date | null;

  @ApiProperty({
    type: Date,
    example: '2025-10-10T10:00:00Z',
    description: 'When content was retrieved',
  })
  public retrievedAt: Date;

  @ApiProperty({
    enum: UserIntegrationContentStatus,
    example: UserIntegrationContentStatus.PROCESSED,
    description: 'Processing status',
  })
  public status: UserIntegrationContentStatus;

  @ApiProperty({
    type: Date,
    example: '2025-10-10T10:00:05Z',
    description: 'Content record creation timestamp',
  })
  public createdAt: Date;

  @ApiProperty({
    type: Date,
    example: '2025-10-10T10:00:15Z',
    description: 'Content record last update timestamp',
  })
  public updatedAt: Date;
}

export class UserIntegrationContentReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegrationContent.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationContentReadManyQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: UserIntegrationContentReadManyQueryDTO;

  @ApiProperty({
    type: Number,
    description: 'Total count of content records',
  })
  public total: number;

  @ApiProperty({
    type: [UserIntegrationContentResult],
    description: 'List of content records',
  })
  public results: UserIntegrationContentResult[];
}

export class UserIntegrationContentReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegrationContent.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserIntegrationContentResult,
    description: 'Content record details',
  })
  public result: UserIntegrationContentResult;
}

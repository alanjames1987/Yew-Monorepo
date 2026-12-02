import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { UserIntegrationContentReadManyQueryDTO } from './request.dto';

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
    description: 'Organization this content is shared with',
  })
  public organizationId: string;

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
    example: '1.0.0',
    description: 'Version of the integration that produced this content',
    nullable: true,
  })
  public integrationVersion: string | null;

  @ApiProperty({
    type: Object,
    example: {
      title: 'Test Email',
      body: 'Full email content...',
      source: 'https://mail.google.com/mail/u/0/#inbox/18a4b5c6d7e8f9',
      metadata: {
        from: 'sender@example.com',
        to: 'user@example.com',
        threadId: '<msg123@gmail.com>',
        hasAttachments: false,
      },
      identities: [
        { value: 'sender@example.com', role: 'sender' },
        { value: 'user@example.com', role: 'recipient' },
      ],
    },
    description:
      'Consistent content shape - title/body/source are populated by ' +
      'every integration; metadata holds anything integration-specific ' +
      '(see plans/user-integration-content-polymorphic.md); identities ' +
      'holds exact-match sender/recipient/organizer/participant values, ' +
      'empty for integrations with no such concept',
  })
  public content: Record<string, any>;

  @ApiProperty({
    type: Number,
    example: 1024,
    description: 'Content size in bytes',
    nullable: true,
  })
  public contentSize: number | null;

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
    type: String,
    example: 'Meeting notes from today discussing project roadmap...',
    description: 'Searchable text extracted from content',
    nullable: true,
  })
  public searchableText: string | null;

  @ApiProperty({
    type: String,
    example: '...meeting notes from today discussing the project roadmap...',
    description:
      'Search-relevance excerpt around the matched query terms. Only ' +
      'populated on search results (empty string when not applicable, e.g. ' +
      'a vector-only hit with no lexical match to highlight); absent on a plain content read.',
    required: false,
  })
  public snippet?: string;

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

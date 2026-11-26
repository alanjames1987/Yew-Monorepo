import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class IntegrationResult {
  @ApiProperty({
    type: String,
    example: 'gmail',
    description: 'Unique domain identifier (snake_case)',
  })
  public domain: string;

  @ApiProperty({
    type: String,
    example: 'Gmail',
  })
  public name: string;

  @ApiProperty({
    type: String,
    example: 'Connect your Gmail account to sync emails',
  })
  public description: string;

  @ApiProperty({
    type: String,
    example: '1.0.0',
  })
  public version: string;

  @ApiProperty({
    type: String,
    example: 'Alan James',
  })
  public author?: string;

  @ApiProperty({
    type: String,
    example: '1.0.0',
    description: 'Manifest schema version',
  })
  public manifest: string;

  @ApiProperty({
    type: Object,
    description: 'UI configuration flow definition',
  })
  public controlFlow: any;

  @ApiProperty({
    type: Object,
    required: false,
    description:
      'Field schema for the per-user integration-type config modal (e.g. ' +
      "Gmail's Google OAuth clientId/clientSecret). Separate from controlFlow.",
  })
  public configFlow?: any;

  @ApiProperty({
    type: String,
    enum: ['external', 'internal'],
    example: 'external',
    description:
      "How a search result for this integration's content should be " +
      "opened. 'external' links straight to content.source, a real " +
      "browsable URL. 'internal' means content.source is not a usable " +
      'URL, and the content should be opened in-app instead.',
  })
  public display: 'external' | 'internal';
}

export class IntegrationReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integration.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: [IntegrationResult],
    description: 'List of available integrations',
  })
  public results: IntegrationResult[];
}

export class IntegrationReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integration.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: IntegrationResult,
    description: 'Integration details',
  })
  public result: IntegrationResult;
}

export class CrawlerServiceStatusResult {
  @ApiProperty({
    type: Boolean,
    description:
      'The backend has HEADLESS_CRAWLER_URL set (the crawler add-on is installed)',
  })
  public configured: boolean;

  @ApiProperty({
    type: Boolean,
    description: 'The headless browser service answered',
  })
  public reachable: boolean;

  @ApiProperty({
    type: Boolean,
    description: 'Pages are fetched through the Tor proxy',
  })
  public proxyConfigured: boolean;
}

export class CrawlerServiceStatusResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integration.readCrawlerServiceStatus';
  }

  @ApiProperty({ type: CrawlerServiceStatusResult })
  public result: CrawlerServiceStatusResult;
}

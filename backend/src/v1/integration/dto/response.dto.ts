import { ApiProperty } from '@nestjs/swagger';

import {
  INTEGRATION_CATEGORIES,
  IntegrationCategory,
} from '../../../common/integration-loader/integration-loader.service';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class IntegrationAvailabilityResult {
  @ApiProperty({ type: Boolean })
  public available: boolean;

  @ApiProperty({ type: String, required: false })
  public title?: string;

  @ApiProperty({ type: String, required: false })
  public message?: string;

  @ApiProperty({ type: String, required: false })
  public docsUrl?: string;
}

export class IntegrationNoticeResult {
  @ApiProperty({ type: String, example: 'For testing only' })
  public title: string;

  @ApiProperty({ type: String, required: false })
  public message?: string;
}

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

  @ApiProperty({
    type: IntegrationNoticeResult,
    required: false,
    description:
      "An optional note from the integration's manifest, shown when someone adds or views it. It doesn't affect whether the integration can run.",
  })
  public notice?: IntegrationNoticeResult;

  @ApiProperty({
    type: String,
    enum: ['community', 'enterprise'],
    example: 'community',
    description:
      "The edition the integration belongs to. 'enterprise' marks one meant for companies, such as Slack.",
  })
  public edition: 'community' | 'enterprise';

  @ApiProperty({
    type: String,
    enum: INTEGRATION_CATEGORIES,
    required: false,
    example: 'email',
    description:
      'What kind of source it is, for grouping and filtering lists of integrations.',
  })
  public category?: IntegrationCategory;

  @ApiProperty({
    type: [String],
    example: ['atlassian', 'bug tracker', 'tickets'],
    description:
      'More words the integration search matches, such as its vendor or other names for it. Empty when it has none.',
  })
  public keywords: string[];

  @ApiProperty({
    type: String,
    enum: ['oauth', 'credentials'],
    example: 'credentials',
    description:
      "How it signs in. 'oauth' connects through the provider's sign-in page and is fixed by re-authenticating; 'credentials' takes a token or password, fixed by updating the integration's credentials.",
  })
  public authType: 'oauth' | 'credentials';

  @ApiProperty({
    type: IntegrationAvailabilityResult,
    description:
      'Whether this integration can run on this install. When available is false, title, message and docsUrl say what is missing.',
  })
  public availability: IntegrationAvailabilityResult;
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

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

// Every field is optional. Omitted = leave that default unchanged; an
// explicit null = clear it. A provided value must be a uuid of a config the
// caller owns (ownership is checked in the service, not just the FK).
//
// @IsOptional() skips validation for both undefined and null, so null
// passes through to the service to clear the default while a string is
// still validated as a uuid.
// ?userId= reads someone else's settings, for an admin (Trello 8rgMr2wW)
export class UserSettingReadQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;
}

export class UserSettingUpdateOneBodyDTO {
  // Someone else's settings, for an admin; omitted for your own
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;

  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description:
      'Embedding config a search queries when the request omits one. Search only - it does not affect which configs index content. null clears it.',
  })
  @IsOptional()
  @IsUUID()
  public defaultSearchEmbeddingConfigId?: string | null;

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description:
      'Rag config the summary uses when a request omits one. null clears it.',
  })
  @IsOptional()
  @IsUUID()
  public defaultRagConfigId?: string | null;

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description:
      'Agent config the agent uses when a request omits one. null clears it.',
  })
  @IsOptional()
  @IsUUID()
  public defaultAgentConfigId?: string | null;

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description:
      'Rerank config search/summary/agent use when a request omits one. null clears it.',
  })
  @IsOptional()
  @IsUUID()
  public defaultRerankConfigId?: string | null;

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description:
      'Citation config the citation stage uses when a request omits one. null clears it.',
  })
  @IsOptional()
  @IsUUID()
  public defaultCitationConfigId?: string | null;
}

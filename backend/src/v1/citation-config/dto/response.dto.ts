import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// apiKey deliberately excluded - never returned over the API.
export class CitationConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: String,
    description: 'The organization that owns it',
  })
  public organizationId: string;

  @ApiProperty({ type: String, description: 'Who created it' })
  public createdByUserId: string;

  @ApiProperty({ type: String, example: 'infinity' })
  public provider: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'User-supplied display label, falls back to model when unset',
  })
  public name: string | null;

  @ApiProperty({ type: String, example: 'BAAI/bge-reranker-v2-m3' })
  public model: string;

  @ApiProperty({ type: String, nullable: true })
  public baseUrl: string | null;

  @ApiProperty({
    type: Number,
    description:
      'Absolute support-score cutoff (0..1); a source is kept as a citation only if its cross-encoder score against the generated summary is >= this value',
    example: 0.5,
  })
  public minConfidence: number;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class CitationConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'citationConfig.createOne';
  }

  @ApiProperty({ type: CitationConfigResult })
  public result: CitationConfigResult;
}

export class CitationConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'citationConfig.readOne';
  }

  @ApiProperty({ type: CitationConfigResult })
  public result: CitationConfigResult;
}

export class CitationConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'citationConfig.readMany';
  }

  @ApiProperty({ type: [CitationConfigResult] })
  public results: CitationConfigResult[];
}

export class CitationConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'citationConfig.updateOne';
  }

  @ApiProperty({ type: CitationConfigResult })
  public result: CitationConfigResult;
}

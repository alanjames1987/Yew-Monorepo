import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsUUID, IsOptional, IsArray } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

// Same array-normalization need as SearchReadManyQueryDTO.inUserIntegrationIds -
// a single `inUserIntegrationIds=x` querystring value parses to a bare
// string, not a single-element array, under Nest's default query parser.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

export class UserIntegrationEmbeddingConfigCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'User integration to attach the embedding config to',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  public userIntegrationId: string;

  @ApiProperty({
    type: String,
    description: 'Embedding config to attach',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  public embeddingConfigId: string;
}

export class UserIntegrationEmbeddingConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'User integration IDs to include',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description: 'User integration IDs to exclude',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description: 'Embedding config IDs to include',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inEmbeddingConfigIds?: string[];

  @ApiPropertyOptional({
    description: 'Embedding config IDs to exclude',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninEmbeddingConfigIds?: string[];
}

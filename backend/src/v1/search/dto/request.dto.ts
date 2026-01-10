import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  MinLength,
  MaxLength,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class SearchReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'Search query string for full-text search',
    type: String,
    example: 'meeting notes',
    required: true,
    minLength: 1,
    maxLength: 500,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  public q: string;

  @ApiPropertyOptional({
    description: 'User integration IDs to include in the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description: 'User integration IDs to exclude from the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIntegrationIds?: string[];
}

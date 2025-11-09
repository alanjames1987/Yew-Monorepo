import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class UserIntegrationContentReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'User IDs to include in the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIds?: string[];

  @ApiPropertyOptional({
    description: 'User IDs to exclude from the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIds?: string[];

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

  @ApiPropertyOptional({
    description: 'Integration domains to include in the filtered results',
    type: [String],
    example: ['gmail', 'slack'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public inIntegrationDomains?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to exclude from the filtered results',
    type: [String],
    example: ['ftp'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public ninIntegrationDomains?: string[];

  @ApiPropertyOptional({
    description: 'External IDs to include in the filtered results',
    type: [String],
    example: ['18a4b5c6d7e8f9', '28b5c6d7e8f9a0'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public inExternalIds?: string[];

  @ApiPropertyOptional({
    description: 'External IDs to exclude from the filtered results',
    type: [String],
    example: ['38c6d7e8f9a0b1'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public ninExternalIds?: string[];
}

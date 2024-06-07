import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsArray, IsOptional, IsMongoId } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserIntegrationGoogleCalendarReadManyQueryDTO extends BaseReadManyQueryDTO {
  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'userIds to include in the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'userIds to exclude from the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserIds: string[];
}

export class UserIntegrationGoogleCalendarReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.userIntegrationGoogleCalendar';
}

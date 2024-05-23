import { ApiPropertyOptional } from '@nestjs/swagger';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description: 'emails to include in the filtered results.',
    example: ['test@test.com'],
  })
  inEmails: string[];

  @ApiPropertyOptional({
    description: 'emails to exclude from the filtered results.',
    example: ['test@test.com'],
  })
  ninEmails: string[];
}

export class UserReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.user';
}

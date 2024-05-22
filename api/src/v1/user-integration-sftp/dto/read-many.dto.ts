import { ApiPropertyOptional } from '@nestjs/swagger';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserIntegrationSFTPReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description: 'userIds to include in the filtered results.',
  })
  inUserIds: string[];

  @ApiPropertyOptional({
    description: 'userIds to exclude from the filtered results.',
  })
  ninUserIds: string[];
}

export class UserIntegrationSFTPReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.userIntegrationSFTP';
}

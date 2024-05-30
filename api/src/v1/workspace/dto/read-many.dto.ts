import { ApiPropertyOptional } from '@nestjs/swagger';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class WorkspaceReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are the creators of the workspaces.',
    example: ['test@test.com'],
  })
  inUserIds: string[];

  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are the creators of the workspaces.',
    example: ['test@test.com'],
  })
  ninUserIds: string[];
}

export class WorkspaceReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.workspace';
}

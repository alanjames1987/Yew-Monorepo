import { ApiPropertyOptional } from '@nestjs/swagger';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserWorkspaceReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are the creators of the workspace.',
  })
  inUserFromIds: string[];

  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are the creators of the workspace.',
  })
  ninUserFromIds: string[];

  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are users granted permission to view the workspace.',
  })
  inUserToIds: string[];

  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are users granted permission to view the workspace.',
  })
  ninUserToIds: string[];

  @ApiPropertyOptional({
    description: 'workspaceIds to include in the filtered results.',
  })
  inWorkspaceIds: string[];

  @ApiPropertyOptional({
    description: 'workspaceIds to exclude from the filtered results.',
  })
  ninWorkspaceIds: string[];

  // TODO: add fields to be able to filter by permissions
  // DO this once you determine the permissions
}

export class UserWorkspaceReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.userWorkspace';
}

import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsArray, IsOptional, IsMongoId } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class UserWorkspaceReadManyQueryDTO extends BaseReadManyQueryDTO {
  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are the creators of the workspace.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserFromIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are the creators of the workspace.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserFromIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are users granted permission to view the workspace.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserToIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are users granted permission to view the workspace.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserToIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'workspaceIds to include in the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inWorkspaceIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'workspaceIds to exclude from the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninWorkspaceIds: string[];

  // TODO: add fields to be able to filter by permissions
  // DO this once you determine the permissions
}

export class UserWorkspaceReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.userWorkspace';
}

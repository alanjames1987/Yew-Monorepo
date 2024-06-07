import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsArray, IsOptional, IsMongoId } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class WorkspaceReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. These are the creators of the workspaces.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserIds: string[];

  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. These are the creators of the workspaces.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserIds: string[];
}

export class WorkspaceReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.workspace';
}

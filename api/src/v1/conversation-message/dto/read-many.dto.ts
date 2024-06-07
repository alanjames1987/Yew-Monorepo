import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsArray, IsOptional, IsMongoId } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class ConversationMessageReadManyQueryDTO extends BaseReadManyQueryDTO {
  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. This is the user who created the conversationMessage.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. This is the user who created the conversationMessage.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'agentIds to include in the filtered results. This is the agent who created the conversationMessage.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inAgentIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'agentIds to exclude from the filtered results. This is the agent who created the conversationMessage.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninAgentIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to include in the filtered results. This is the workspace the conversationMessage uses for its RAG context.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inWorkspaceIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description:
      'userIds to exclude from the filtered results. This is the workspace the conversationMessage uses for its RAG context.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninWorkspaceIds: string[];
}

export class ConversationMessageReadManyResponseDTO extends BaseReadManyResponseDTO {
  public operation: string = 'readMany.conversationMessage';
}

import { ApiProperty } from '@nestjs/swagger';

import { IsString } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class ConversationCreateOneBodyDTO {
  @ApiProperty({
    type: String,
  })
  @IsString()
  message: string;
}

export class ConversationCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.conversation';
}

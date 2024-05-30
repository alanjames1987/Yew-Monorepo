import { ApiProperty } from '@nestjs/swagger';

import { IsString } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class ConversationMessageCreateOneBodyDTO {
  @ApiProperty({
    type: String,
  })
  @IsString()
  message: string;
}

export class ConversationMessageCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.conversationMessage';
}

// DTOs

import { ConversationMessageCreateOneResponseDTO } from './create-one.dto';

export class ConversationMessageReadOneResponseDTO extends ConversationMessageCreateOneResponseDTO {
  operation: string = 'readOne.conversationMessage';
}

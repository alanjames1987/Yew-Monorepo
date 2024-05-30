// DTOs

import { ConversationCreateOneResponseDTO } from './create-one.dto';

export class ConversationReadOneResponseDTO extends ConversationCreateOneResponseDTO {
  operation: string = 'readOne.conversation';
}

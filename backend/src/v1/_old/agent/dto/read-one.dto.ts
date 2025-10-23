// DTOs

import { AgentCreateOneResponseDTO } from './create-one.dto';

export class AgentReadOneResponseDTO extends AgentCreateOneResponseDTO {
  operation: string = 'readOne.agent';
}

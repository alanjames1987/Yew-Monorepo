// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class AgentReadManyQueryDTO extends BaseReadManyQueryDTO {}

export class AgentReadManyResponseDTO extends BaseReadManyResponseDTO {
  public operation: string = 'readMany.agent';
}

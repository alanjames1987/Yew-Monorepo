// DTOs

import { WorkspaceCreateOneResponseDTO } from './create-one.dto';

export class WorkspaceReadOneResponseDTO extends WorkspaceCreateOneResponseDTO {
  operation: string = 'readOne.workspace';
}

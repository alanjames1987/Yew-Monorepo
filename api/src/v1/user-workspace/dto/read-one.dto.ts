// DTOs

import { UserWorkspaceCreateOneResponseDTO } from './create-one.dto';

export class UserWorkspaceReadOneResponseDTO extends UserWorkspaceCreateOneResponseDTO {
  operation: string = 'readOne.userWorkspace';
}

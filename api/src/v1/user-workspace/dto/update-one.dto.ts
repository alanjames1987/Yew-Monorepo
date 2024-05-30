import { PartialType } from '@nestjs/mapped-types';

// DTOs

import {
  UserWorkspaceCreateOneBodyDTO,
  UserWorkspaceCreateOneResponseDTO,
} from './create-one.dto';

export class UserWorkspaceUpdateOneBodyDTO extends PartialType(
  UserWorkspaceCreateOneBodyDTO,
) {}

export class UserWorkspaceUpdateOneResponseDTO extends UserWorkspaceCreateOneResponseDTO {
  operation: string = 'updateOne.userWorkspace';
}

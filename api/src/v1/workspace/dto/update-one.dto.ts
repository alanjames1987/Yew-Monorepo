import { PartialType } from '@nestjs/mapped-types';

// DTOs

import {
  WorkspaceCreateOneBodyDTO,
  WorkspaceCreateOneResponseDTO,
} from './create-one.dto';

export class WorkspaceUpdateOneBodyDTO extends PartialType(
  WorkspaceCreateOneBodyDTO,
) {}

export class WorkspaceUpdateOneResponseDTO extends WorkspaceCreateOneResponseDTO {
  operation: string = 'updateOne.workspace';
}

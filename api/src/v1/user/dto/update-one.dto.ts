import { PartialType } from '@nestjs/mapped-types';

// DTOs

import {
  UserCreateOneBodyDTO,
  UserCreateOneResponseDTO,
} from './create-one.dto';

export class UserUpdateOneBodyDTO extends PartialType(UserCreateOneBodyDTO) {}

export class UserUpdateOneResponseDTO extends UserCreateOneResponseDTO {
  operation: string = 'updateOne.user';
}

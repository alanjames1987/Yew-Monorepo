import { OmitType } from '@nestjs/swagger';

// DTOs

import {
  UserCreateOneBodyDTO,
  UserCreateOneResponseDTO,
} from './create-one.dto';

export class UserUpdateOneBodyDTO extends OmitType(UserCreateOneBodyDTO, [
  'email',
  'password',
]) {}

export class UserUpdateOneResponseDTO extends UserCreateOneResponseDTO {
  operation: string = 'updateOne.user';
}

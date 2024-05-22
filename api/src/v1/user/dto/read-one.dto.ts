// DTOs

import { UserCreateOneResponseDTO } from './create-one.dto';

export class UserReadOneResponseDTO extends UserCreateOneResponseDTO {
  operation: string = 'readOne.user';
}

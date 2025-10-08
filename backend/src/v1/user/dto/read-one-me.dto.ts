// DTOs

import { UserCreateOneResponseDTO } from './create-one.dto';

export class UserReadOneMeResponseDTO extends UserCreateOneResponseDTO {
  operation: string = 'readOneMe.user';
}

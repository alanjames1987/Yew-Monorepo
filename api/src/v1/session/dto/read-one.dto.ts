// DTOs

import { SessionCreateOneResponseDTO } from './create-one.dto';

export class SessionReadOneResponseDTO extends SessionCreateOneResponseDTO {
  operation: string = 'readOne.session';
}

import { BaseReadOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationRsyncReadOneResponseDTO extends BaseReadOneResponseDTO {
  operation: string = 'readOne.userIntegrationRsync';
}

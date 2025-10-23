import { BaseReadOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationSFTPReadOneResponseDTO extends BaseReadOneResponseDTO {
  operation: string = 'readOne.userIntegrationSFTP';
}

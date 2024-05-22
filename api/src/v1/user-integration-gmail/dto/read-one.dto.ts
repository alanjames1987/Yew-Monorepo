import { BaseReadOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationGmailReadOneResponseDTO extends BaseReadOneResponseDTO {
  operation: string = 'readOne.userIntegrationGmail';
}

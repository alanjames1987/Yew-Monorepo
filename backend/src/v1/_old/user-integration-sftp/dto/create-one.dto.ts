import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationSFTPCreateOneBodyDTO {
  // TODO: add fields
}

export class UserIntegrationSFTPCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.userIntegrationSFTP';
}

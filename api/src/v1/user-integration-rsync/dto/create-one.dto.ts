import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationRsyncCreateOneBodyDTO {
  // TODO: add fields
}

export class UserIntegrationRsyncCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.userIntegrationRsync';
}

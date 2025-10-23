import { BaseReadOneResponseDTO } from '../../../dto/responses';

export class UserIntegrationGoogleCalendarReadOneResponseDTO extends BaseReadOneResponseDTO {
  operation: string = 'readOne.userIntegrationGoogleCalendar';
}

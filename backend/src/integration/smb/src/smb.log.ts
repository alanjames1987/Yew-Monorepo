import { createLogs } from '../../../common/logger/create-logs.helper';

export const smbLogs = createLogs('smbLogs', {
  authenticationValidated: 'Authentication validated',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
});

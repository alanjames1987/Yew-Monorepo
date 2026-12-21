import { createLogs } from '../../../common/logger/create-logs.helper';

export const dropboxLogs = createLogs('dropboxLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
});

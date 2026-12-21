import { createLogs } from '../../../common/logger/create-logs.helper';

export const s3Logs = createLogs('s3Logs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
});

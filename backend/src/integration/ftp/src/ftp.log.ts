import { createLogs } from '../../../common/logger/create-logs.helper';

export const ftpLogs = createLogs('ftpLogs', {
  connectedToServer: 'Connected to FTP server',
  failedToConnectToServer: 'Failed to connect to FTP server with error: $ERROR',
  authenticationValidated: 'Authentication validated',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  connectionClosed: 'Connection closed',
  errorClosingConnection: 'Error closing connection with error: $ERROR',
});

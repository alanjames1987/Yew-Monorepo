import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Session Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 * Use $VARIABLE placeholders for dynamic values (e.g., $SESSION_ID, $USER_ID, $EMAIL).
 */
export const userSessionLogs = createLogs('userSessionLogs', {
  // createOne method (login)
  createOneStarting:
    'User session creation process initiated for email: $EMAIL',
  createOneComplete:
    'User session successfully created with sessionId: $SESSION_ID for userId: $USER_ID',
  createOneInvalidCredentialsError:
    'User session creation failed - invalid credentials for email: $EMAIL',
  createOneUnexpectedError:
    'Unexpected error during user session creation for email: $EMAIL with error: $ERROR',

  // readOne method
  readOneStarting:
    'Single user session retrieval initiated for sessionId: $SESSION_ID and userId: $USER_ID',
  readOneComplete:
    'Single user session retrieval completed for sessionId: $SESSION_ID and userId: $USER_ID',
  readOneNotFoundError:
    'User session not found for sessionId: $SESSION_ID and userId: $USER_ID',
  readOneUnexpectedError:
    'Unexpected error during single user session retrieval for sessionId: $SESSION_ID and userId: $USER_ID with error: $ERROR',

  // readMany method
  readManyStarting:
    'User session list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'User session list retrieval completed for userId: $USER_ID with total: $TOTAL and returned: $RETURNED',
  readManyUnexpectedError:
    'Unexpected error during user session list retrieval for userId: $USER_ID with error: $ERROR',

  // deleteOne method (logout)
  deleteOneStarting:
    'User session deletion process initiated for sessionId: $SESSION_ID',
  deleteOneComplete:
    'User session successfully deleted for sessionId: $SESSION_ID',
  deleteOneUnexpectedError:
    'Unexpected error during user session deletion for sessionId: $SESSION_ID with error: $ERROR',
});

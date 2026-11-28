import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Integration Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 * Use $VARIABLE placeholders for dynamic values (e.g., $ID, $USER_ID, $INTEGRATION_DOMAIN).
 */
export const userIntegrationLogs = createLogs('userIntegrationLogs', {
  // createOne method
  createOneStarting:
    'User integration creation process initiated for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  createOneComplete:
    'User integration successfully created with id: $ID for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  createOneAlreadyExistsError:
    'User integration creation failed - already exists for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  createOneAttachAlwaysApplyFailed:
    'Attaching always-apply embedding configs to new user integration $ID failed (integration still created) - error: $ERROR',
  createOneUnexpectedError:
    'Unexpected error during user integration creation for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN with error: $ERROR',

  // readMany method
  readManyStarting: 'User integration list retrieval initiated',
  readManyComplete:
    'User integration list retrieval completed with total: $TOTAL and returned: $RETURNED',
  readManyUnexpectedError:
    'Unexpected error during user integration list retrieval with error: $ERROR',

  // readOne method
  readOneStarting: 'Single user integration retrieval initiated for id: $ID',
  readOneComplete:
    'Single user integration retrieval completed for id: $ID with userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  readOneNotFoundError: 'User integration not found for id: $ID',
  readOneUnexpectedError:
    'Unexpected error during single user integration retrieval for id: $ID with error: $ERROR',

  // updateOne method
  updateOneStarting: 'User integration update process initiated for id: $ID',
  updateOneComplete:
    'User integration successfully updated for id: $ID with userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  updateOneNotFoundError:
    'User integration update failed - not found for id: $ID',
  updateOneUnexpectedError:
    'Unexpected error during user integration update for id: $ID with error: $ERROR',

  // deleteOne method
  deleteOneStarting: 'User integration deletion process initiated for id: $ID',
  deleteOneComplete: 'User integration successfully deleted for id: $ID',
  deleteOneNotFoundError:
    'User integration deletion failed - not found for id: $ID',
  deleteOneUnexpectedError:
    'Unexpected error during user integration deletion for id: $ID with error: $ERROR',

  // callback method (OAuth)
  callbackUnexpectedError:
    'Unexpected error during OAuth callback for integration: $INTEGRATION_DOMAIN with error: $ERROR',
});

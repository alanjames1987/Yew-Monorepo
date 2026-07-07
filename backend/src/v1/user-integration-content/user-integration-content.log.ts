import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Integration Content Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const userIntegrationContentLogs = createLogs(
  'userIntegrationContentLogs',
  {
    // readMany
    readManyStarting: 'Content retrieval starting for readMany query',
    readManyComplete:
      'Content retrieval completed successfully with $TOTAL results',
    readManyUnexpectedError:
      'Unexpected error occurred during readMany operation',

    // readOne
    readOneStarting: 'Content retrieval starting for id: $ID',
    readOneComplete: 'Content retrieved successfully for id: $ID',
    readOneNotFound: 'Content not found in database for id: $ID',
    readOneUnexpectedError:
      'Unexpected error occurred during readOne operation for id: $ID',

    // createOne
    createOneStarting:
      'Creating content for user-integration $INTEGRATION_ID, user $USER_ID, domain $DOMAIN',
    createOneComplete: 'Content created successfully with id: $ID',
    createOneDuplicateSkipped:
      'Content for external ID $EXTERNAL_ID on user-integration $INTEGRATION_ID already exists (lost a concurrent insert race) - skipping',
    createOneUnexpectedError:
      'Unexpected error occurred during createOne operation for user-integration $INTEGRATION_ID',

    // softDeleteByUserIntegrationId (cascades from user-integration soft delete)
    softDeleteByUserIntegrationIdStarting:
      'Soft deleting all content for user-integration $INTEGRATION_ID',
    softDeleteByUserIntegrationIdComplete:
      'Soft deleted $COUNT content row(s) for user-integration $INTEGRATION_ID',
    softDeleteByUserIntegrationIdUnexpectedError:
      'Unexpected error occurred while soft deleting content for user-integration $INTEGRATION_ID',

    // Size monitoring
    largeContentWarning:
      'Large content detected: $SIZE MB for user-integration: $INTEGRATION, type: $TYPE',
  },
);

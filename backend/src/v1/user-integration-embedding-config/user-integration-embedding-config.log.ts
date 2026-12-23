import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Integration Embedding Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const userIntegrationEmbeddingConfigLogs = createLogs(
  'userIntegrationEmbeddingConfigLogs',
  {
    // createOne method
    createOneStarting:
      'User integration embedding config creation initiated for userIntegrationId: $USER_INTEGRATION_ID and embeddingConfigId: $EMBEDDING_CONFIG_ID',
    createOneComplete:
      'User integration embedding config $ID created for userIntegrationId: $USER_INTEGRATION_ID and embeddingConfigId: $EMBEDDING_CONFIG_ID',
    createOneAlreadyExistsError:
      'User integration embedding config creation failed - already exists for userIntegrationId: $USER_INTEGRATION_ID and embeddingConfigId: $EMBEDDING_CONFIG_ID',
    createOneAutoReindexFailed:
      'Automatic reindex after attaching embeddingConfigId: $EMBEDDING_CONFIG_ID to userIntegrationId: $USER_INTEGRATION_ID failed (attachment still saved) - error: $ERROR',

    // attachAlwaysApplyConfigs method
    attachAlwaysApplyConfigsStarting:
      'Attaching $COUNT always-apply embedding configs to new userIntegrationId: $USER_INTEGRATION_ID',
    attachAlwaysApplyConfigsOneFailed:
      'Failed to attach always-apply embeddingConfigId: $EMBEDDING_CONFIG_ID to new userIntegrationId: $USER_INTEGRATION_ID (integration still created) - error: $ERROR',
    attachAlwaysApplyConfigsComplete:
      'Attached $COUNT always-apply embedding configs to new userIntegrationId: $USER_INTEGRATION_ID',

    // readMany method
    readManyStarting:
      'User integration embedding config list retrieval initiated',
    readManyComplete:
      'User integration embedding config list retrieval completed with total: $TOTAL',

    // readOne method
    readOneNotFoundError:
      'User integration embedding config not found for id: $ID',

    // deleteOne method
    deleteOneStarting:
      'User integration embedding config deletion initiated for id: $ID',
    deleteOneComplete: 'User integration embedding config $ID deleted',
    deleteOneNotFoundError:
      'User integration embedding config deletion failed - not found for id: $ID',

    // softDeleteByUserIntegrationId method
    softDeleteByUserIntegrationIdComplete:
      'Deleted $COUNT embedding config link(s) of deleted user integration $USER_INTEGRATION_ID',
  },
);

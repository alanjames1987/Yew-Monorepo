import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Embedding Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const embeddingConfigLogs = createLogs('embeddingConfigLogs', {
  // createOne method
  createOneStarting:
    'Embedding config creation initiated for userId: $USER_ID and provider: $PROVIDER',
  createOneValidating:
    'Validating embedding config via embedQuery("ok") for provider: $PROVIDER',
  createOneValidationFailed:
    'Embedding config validation failed for provider: $PROVIDER with error: $ERROR',
  createOneIndexProvisioned:
    'Elasticsearch index $INDEX provisioned with dimension $DIMENSION for embedding config $ID',
  createOneComplete:
    'Embedding config $ID created for userId: $USER_ID and provider: $PROVIDER with dimension: $DIMENSION',
  createOneUnexpectedError:
    'Unexpected error during embedding config creation for userId: $USER_ID with error: $ERROR',

  // readMany / readOne
  readManyStarting:
    'Embedding config list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'Embedding config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Embedding config not found for id: $ID',

  // attach/detach
  attachStarting:
    'Attaching embedding config $EMBEDDING_CONFIG_ID to user integration $USER_INTEGRATION_ID',
  attachComplete:
    'Embedding config $EMBEDDING_CONFIG_ID attached to user integration $USER_INTEGRATION_ID',
  attachAlreadyExistsError:
    'Embedding config $EMBEDDING_CONFIG_ID is already attached to user integration $USER_INTEGRATION_ID',
  detachStarting:
    'Detaching embedding config $EMBEDDING_CONFIG_ID from user integration $USER_INTEGRATION_ID',
  detachComplete:
    'Embedding config $EMBEDDING_CONFIG_ID detached from user integration $USER_INTEGRATION_ID',
  detachNotFoundError:
    'No attachment found between user integration $USER_INTEGRATION_ID and embedding config $EMBEDDING_CONFIG_ID',
});

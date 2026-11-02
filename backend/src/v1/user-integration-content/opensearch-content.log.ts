import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * OpenSearch Content Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const opensearchContentLogs = createLogs('opensearchContentLogs', {
  indexOneStarting:
    'Indexing content $ID into OpenSearch for user-integration $INTEGRATION_ID',
  indexOneComplete: 'Content $ID indexed successfully into OpenSearch',
  indexOneFailed:
    'Failed to index content $ID into OpenSearch for user-integration $INTEGRATION_ID: $ERROR',
  deleteOneStarting: 'Deleting content $ID from OpenSearch',
  deleteOneComplete:
    'Content $ID deleted from OpenSearch (or was already absent)',
  deleteOneFailed: 'Failed to delete content $ID from OpenSearch: $ERROR',
});

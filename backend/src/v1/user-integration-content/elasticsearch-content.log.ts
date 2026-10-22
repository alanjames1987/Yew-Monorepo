import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Elasticsearch Content Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const elasticsearchContentLogs = createLogs('elasticsearchContentLogs', {
  indexOneStarting:
    'Indexing content $ID into Elasticsearch for user-integration $INTEGRATION_ID',
  indexOneComplete: 'Content $ID indexed successfully into Elasticsearch',
  indexOneFailed:
    'Failed to index content $ID into Elasticsearch for user-integration $INTEGRATION_ID: $ERROR',
  deleteOneStarting: 'Deleting content $ID from Elasticsearch',
  deleteOneComplete:
    'Content $ID deleted from Elasticsearch (or was already absent)',
  deleteOneFailed: 'Failed to delete content $ID from Elasticsearch: $ERROR',
});

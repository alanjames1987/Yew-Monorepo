import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Integration Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 * Use $VARIABLE placeholders for dynamic values (e.g., $DOMAIN, $NAME, $TOTAL).
 */
export const integrationLogs = createLogs('integrationLogs', {
  // readMany method
  readManyStarting: 'Integration list retrieval initiated',
  readManyComplete:
    'Integration list retrieval completed with total: $TOTAL and returned: $RETURNED',
  readManyUnexpectedError:
    'Unexpected error during integration list retrieval with error: $ERROR',

  // readOne method
  readOneStarting: 'Single integration retrieval by domain initiated',
  readOneComplete:
    'Single integration retrieval completed for domain: $DOMAIN with name: $NAME',
  readOneNotFound: 'Integration not found for domain: $DOMAIN',
  readOneUnexpectedError:
    'Unexpected error during single integration retrieval for domain: $DOMAIN with error: $ERROR',

  // readOneIcon method
  readOneIconStarting: 'Integration icon retrieval initiated',
  readOneIconComplete:
    'Integration icon retrieved successfully for domain: $DOMAIN with size: $SIZE bytes',
  readOneIconNotFound: 'Integration icon not found for domain: $DOMAIN',
  readOneIconUnexpectedError:
    'Unexpected error during icon retrieval for domain: $DOMAIN with error: $ERROR',
});

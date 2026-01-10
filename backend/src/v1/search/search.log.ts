import { createLogs } from '../../common/logger/create-logs.helper';

export const searchLogs = createLogs('searchLogs', {
  searchStarting: 'Search initiated with query: $QUERY',
  searchComplete: 'Search completed: returned $COUNT results',
  searchUnexpectedError: 'Unexpected error during search operation: $ERROR',
});

import { createLogs } from '../../common/logger/create-logs.helper';

export const teamGrantLogs = createLogs('teamGrantLogs', {
  updateManyComplete:
    'Permissions for team $TEAM_ID replaced: $ADDED added, $REMOVED removed',
});

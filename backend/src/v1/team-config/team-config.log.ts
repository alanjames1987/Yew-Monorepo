import { createLogs } from '../../common/logger/create-logs.helper';

export const teamConfigLogs = createLogs('teamConfigLogs', {
  updateOneComplete: 'Default configs for team $TEAM_ID updated',
});

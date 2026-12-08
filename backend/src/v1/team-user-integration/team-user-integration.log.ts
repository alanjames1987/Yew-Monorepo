import { createLogs } from '../../common/logger/create-logs.helper';

export const teamUserIntegrationLogs = createLogs('teamUserIntegrationLogs', {
  createOneComplete:
    'Integration $USER_INTEGRATION_ID shared with team $TEAM_ID',
  deleteOneComplete: 'Share $ID removed',
});

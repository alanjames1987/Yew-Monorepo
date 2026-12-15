import { createLogs } from '../../common/logger/create-logs.helper';

export const organizationGrantLogs = createLogs('organizationGrantLogs', {
  updateManyComplete:
    'Permissions for user $USER_ID in organization $ORGANIZATION_ID replaced: $ADDED added, $REMOVED removed',
  deleteManyForUserInOrganizationComplete:
    'Permissions for user $USER_ID in organization $ORGANIZATION_ID ended: $REMOVED removed',
});

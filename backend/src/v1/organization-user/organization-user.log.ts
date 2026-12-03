import { createLogs } from '../../common/logger/create-logs.helper';

export const organizationUserLogs = createLogs('organizationUserLogs', {
  createOneComplete: 'Organization member $ID created',
  readManyComplete:
    'Organization member list retrieval completed with total: $TOTAL',
  notFoundError: 'Organization member not found for id: $ID',
  deleteOneComplete: 'Organization member $ID deleted',
  lastMemberError: 'Organization member $ID is the last one and was kept',
  deleteManyByUserIdComplete:
    'All organization memberships removed for deleted user $USER_ID',
});

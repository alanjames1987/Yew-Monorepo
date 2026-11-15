import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Setting Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const userSettingLogs = createLogs('userSettingLogs', {
  // read (get-or-create the singleton row)
  readStarting: 'User setting retrieval initiated for userId: $USER_ID',
  readComplete: 'User setting retrieved for userId: $USER_ID',

  // updateOne
  updateStarting: 'User setting update initiated for userId: $USER_ID',
  updateComplete: 'User setting updated for userId: $USER_ID',
  configNotFound:
    'User setting update referenced a $KIND config not owned by userId: $USER_ID with id: $ID',
});

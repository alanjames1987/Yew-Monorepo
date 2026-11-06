import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Tutorial Status Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const tutorialStatusLogs = createLogs('tutorialStatusLogs', {
  // createOne
  createOneStarting:
    'Tutorial status creation initiated for userId: $USER_ID and tutorialName: $TUTORIAL_NAME',
  createOneComplete:
    'Tutorial status $ID created for userId: $USER_ID and tutorialName: $TUTORIAL_NAME',
  createOneAlreadyExistsError:
    'Tutorial status already exists for userId: $USER_ID and tutorialName: $TUTORIAL_NAME',

  // readMany / readOne / readMe
  readManyStarting:
    'Tutorial status list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'Tutorial status list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Tutorial status not found for id: $ID',
  readMeComplete:
    'Tutorial status /me retrieval completed for userId: $USER_ID with total: $TOTAL',

  // updateOne
  updateOneComplete:
    'Tutorial status updated for userId: $USER_ID and tutorialName: $TUTORIAL_NAME',
  updateOneNotFoundError:
    'Tutorial status not found for userId: $USER_ID and tutorialName: $TUTORIAL_NAME',
});

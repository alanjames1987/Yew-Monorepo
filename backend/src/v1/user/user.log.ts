import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * User Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 * Use $VARIABLE placeholders for dynamic values (e.g., $USER_ID, $EMAIL).
 */
export const userLogs = createLogs('userLogs', {
  // createOne method
  createOneStarting: 'User creation process initiated for email: $EMAIL',
  createOneComplete: 'User successfully created with id: $ID and email: $EMAIL',
  createOneAlreadyExistsError:
    'User creation failed - user with email: $EMAIL already exists',
  createOneUnexpectedError:
    'Unexpected error during user creation for email: $EMAIL with error: $ERROR',

  // signUp method
  signUpStarting: 'Sign-up initiated for email: $EMAIL',
  signUpComplete:
    'Sign-up completed: user $ID with email $EMAIL owns organization $ORGANIZATION_ID',
  signUpClosedError: 'Sign-up refused for email: $EMAIL - sign-up is closed',

  // readSignUpStatus method
  readSignUpStatusComplete:
    'Sign-up status read completed with existing user count: $COUNT',

  // readMany method
  readManyStarting: 'User list retrieval initiated',
  readManyComplete:
    'User list retrieval completed with total: $TOTAL and returned: $RETURNED',
  readManyUnexpectedError:
    'Unexpected error during user list retrieval with error: $ERROR',

  // readOne method
  readOneStarting: 'Single user retrieval initiated for id: $ID',
  readOneComplete:
    'Single user retrieval completed for id: $ID and email: $EMAIL',
  readOneNotFoundError: 'User not found for id: $ID',
  readOneUnexpectedError:
    'Unexpected error during single user retrieval for id: $ID with error: $ERROR',

  // readOneMe method
  readOneMeStarting: 'Current user retrieval initiated for id: $ID',
  readOneMeComplete:
    'Current user retrieval completed for id: $ID and email: $EMAIL',
  readOneMeNotFoundError: 'Current user not found for id: $ID',
  readOneMeUnexpectedError:
    'Unexpected error during current user retrieval for id: $ID with error: $ERROR',

  // updateOne method
  updateOneStarting: 'User update process initiated for id: $ID',
  updateOneComplete: 'User successfully updated for id: $ID and email: $EMAIL',
  updateOneNotFoundError: 'User not found for id: $ID',
  updateOneUnexpectedError:
    'Unexpected error during user update for id: $ID with error: $ERROR',

  // deleteOne method
  deleteOneOwnsOrganizationError:
    'User $ID owns an organization and was not deleted',
  deleteOneStarting: 'User deletion process initiated for id: $ID',
  deleteOneComplete: 'User successfully deleted for id: $ID',
  deleteOneNotFoundError: 'User not found for id: $ID',
  deleteOneUnexpectedError:
    'Unexpected error during user deletion for id: $ID with error: $ERROR',
  deleteOneCascadingToUserIntegrations:
    'Cascading user deletion for id: $ID to $COUNT user-integration(s)',

  // updatePassword method
  updatePasswordStarting:
    'User password update process initiated for id: $ID or email: $EMAIL',
  updatePasswordComplete:
    'User password successfully updated for id: $ID and email: $EMAIL',
  updatePasswordNotFoundError: 'User not found for id: $ID or email: $EMAIL',
  updatePasswordUnexpectedError:
    'Unexpected error during user password update for id: $ID or email: $EMAIL with error: $ERROR',
});

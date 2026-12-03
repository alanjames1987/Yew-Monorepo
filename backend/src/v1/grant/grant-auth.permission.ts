import { defineRecipe } from '../../common/permission/recipe';
import type { GrantAuthService } from './grant-auth.service';

// Reads the caller's own grants for GrantGuard. (Trello RF4uCiqn)
export const grantAuthRecipe = defineRecipe<unknown, GrantAuthService>({
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readCaller: {
      internal:
        'AuthorizationGuard and McpAuthorizationGuard, for the signed-in user',
    },
    readPermissionsForUser: {
      internal: "GrantGuard, reading the signed-in user's own grants",
    },
  },
});

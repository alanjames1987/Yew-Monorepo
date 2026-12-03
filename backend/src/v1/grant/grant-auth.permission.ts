import { defineRecipe } from '../../common/permission/recipe';
import type { GrantAuthService } from './grant-auth.service';

// Reads the caller's own grants for GrantGuard. (Trello RF4uCiqn)
export const grantAuthRecipe = defineRecipe<unknown, GrantAuthService>({
  methods: {
    readPermissionsForUser: {
      internal: "GrantGuard, reading the signed-in user's own grants",
    },
  },
});

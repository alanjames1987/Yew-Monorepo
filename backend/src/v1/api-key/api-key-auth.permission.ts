import { defineRecipe } from '../../common/permission/recipe';
import type { ApiKeyAuthService } from './api-key-auth.service';

// Turns an API key into its user before anyone is known. (Trello RF4uCiqn)
export const apiKeyAuthRecipe = defineRecipe<unknown, ApiKeyAuthService>({
  methods: {
    // No restriction: this runs without a caller (see the reason).
    resolveUserId: {
      open: 'AuthorizationGuard resolves a bearer key before there is a caller',
    },
  },
});

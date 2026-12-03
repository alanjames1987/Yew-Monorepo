import { defineRecipe } from '../../common/permission/recipe';
import type { IntegrationService } from './integration.service';

// The catalog of integration types, the same for everyone. (Trello RF4uCiqn)
export const integrationRecipe = defineRecipe<unknown, IntegrationService>({
  methods: {
    // No restriction: this runs without a caller (see the reason).
    readMany: {
      open: 'the list of integration types is the same for everyone',
    },
    // No restriction: this runs without a caller (see the reason).
    readOne: { open: 'the list of integration types is the same for everyone' },
    // No restriction: this runs without a caller (see the reason).
    readOneIcon: {
      open: 'the list of integration types is the same for everyone',
    },
  },
});

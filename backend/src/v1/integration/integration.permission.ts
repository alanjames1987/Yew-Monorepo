import { defineRecipe } from '../../common/permission/recipe';
import type { IntegrationService } from './integration.service';

// The catalog of integration types, the same for everyone. (Trello RF4uCiqn)
export const integrationRecipe = defineRecipe<unknown, IntegrationService>({
  methods: {
    readMany: {
      open: 'the list of integration types is the same for everyone',
    },
    readOne: { open: 'the list of integration types is the same for everyone' },
    readOneIcon: {
      open: 'the list of integration types is the same for everyone',
    },
  },
});

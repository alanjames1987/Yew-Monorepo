import { defineRecipe } from '../../common/permission/recipe';

import { GrantEntity } from './entities/grant.entity';
import type { GrantService } from './grant.service';

// Grants. Giving and removing them (Trello 8rgMr2wW) will get their own rules.
// (Trello RF4uCiqn)
export const grantRecipe = defineRecipe<GrantEntity, GrantService>({
  entity: GrantEntity,
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOne: {
      internal:
        'OrganizationService, giving the creator * in a new organization',
    },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    readMe: { own: 'userId' },
  },
});

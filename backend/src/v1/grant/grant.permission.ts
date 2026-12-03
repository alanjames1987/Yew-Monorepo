import { defineRecipe } from '../../common/permission/recipe';

import { GrantEntity } from './entities/grant.entity';
import type { GrantService } from './grant.service';

// Grants. Giving and removing them (Trello 8rgMr2wW) will get their own rules.
// (Trello RF4uCiqn)
export const grantRecipe = defineRecipe<GrantEntity, GrantService>({
  entity: GrantEntity,
  methods: {
    createOne: {
      internal:
        'OrganizationService, giving the creator * in a new organization',
    },
    readMe: { own: 'userId' },
  },
});

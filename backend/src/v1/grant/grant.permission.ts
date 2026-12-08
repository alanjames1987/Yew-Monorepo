import { defineRecipe } from '../../common/permission/recipe';

import { GrantEntity } from './entities/grant.entity';
import type { GrantService } from './grant.service';

// Grants. Only `*` holders can give and remove them for now, with no limit
// on what they give (Trello 8rgMr2wW).
// (Trello RF4uCiqn)
export const grantRecipe = defineRecipe<GrantEntity, GrantService>({
  resource: 'grant',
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
    // Refused unless you hold grant.readMany somewhere. The service then only
    // finds grants in organizations where you hold it (a grant on a team
    // counts for that team's organization).
    readMany: { all: true },
    // Refused unless you hold grant.updateMany somewhere, and the service only
    // changes grants in organizations where you hold it. Nothing checks that
    // you hold what you give (Trello 8rgMr2wW): for trying the system out.
    updateMany: { all: true },
    // Uses grant.readMany, like readMany: what someone would reach
    preview: { permission: 'readMany', all: true },
    // The list of permissions; nothing to narrow
    available: { open: "the list of permission names, not anyone's data" },
  },
});

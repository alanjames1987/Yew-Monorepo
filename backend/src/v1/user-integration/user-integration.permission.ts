import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationEntity } from './entities/user-integration.entity';
import type { UserIntegrationService } from './user-integration.service';

// Integrations belong to the user who connected them. With .others grants,
// people see each other's. (Trello RF4uCiqn)
export const userIntegrationRecipe = defineRecipe<
  UserIntegrationEntity,
  UserIntegrationService
>({
  resource: 'userIntegration',
  entity: UserIntegrationEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // userIntegration.createOne in some organization or team. The new row's
    // userId must be you.
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold userIntegration.readMany
    // in any organization or team. With userIntegration.readMany.others on a
    // team, also rows of integrations their owners shared with that team. Every
    // other row is left out, and without the grant no rows match.
    readMany: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // Includes rows whose userId is you, if you hold userIntegration.readOne in
    // any organization or team. With userIntegration.readOne.others on a team,
    // also rows of integrations their owners shared with that team. Every other
    // row is left out, and without the grant no rows match.
    readOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // Includes rows whose userId is you, if you hold userIntegration.updateOne
    // in any organization or team. With userIntegration.updateOne.others on a
    // team, also rows of integrations their owners shared with that team. Every
    // other row is left out, and without the grant no rows match. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    updateOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // Includes rows whose userId is you, if you hold userIntegration.deleteOne
    // in any organization or team. With userIntegration.deleteOne.others on a
    // team, also rows of integrations their owners shared with that team. Every
    // other row is left out, and without the grant no rows match. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    deleteOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    readOnePolling: { system: 'the poller and credential refresh' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    readManyPolling: { system: 'the polling scheduler' },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readIdsByUserIds: {
      internal:
        'SearchService, after narrowing to the people the caller can search',
    },
    // A write, so nothing is filtered: it is refused unless you hold
    // userIntegration.createOne in some organization or team. The new row's
    // userId must be you.
    // Starting OAuth connects your own account
    authorize: { permission: 'createOne', values: { userId: 'self' } },
    // No restriction: this runs without a caller (see the reason).
    callback: {
      open: "the provider's redirect; the state token ties it to authorize",
    },
  },
});

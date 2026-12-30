import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationEntity } from './entities/user-integration.entity';
import type { UserIntegrationService } from './user-integration.service';

// Integrations belong to the user who connected them (Trello RF4uCiqn).
// Others can read one once its owner shares it with a team they're on
// (Trello pdbQfza6); only the owner changes it.
export const userIntegrationRecipe = defineRecipe<
  UserIntegrationEntity,
  UserIntegrationService
>({
  resource: 'userIntegration',
  entity: UserIntegrationEntity,
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // userIntegration.create in some organization. The new row's userId must
    // be you.
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold userIntegration.read
    // in any organization. Also rows of integrations shared with a team you're
    // on. Every other row is left out, and without the grant no rows match.
    readMany: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // Includes rows whose userId is you, if you hold userIntegration.read in
    // any organization. Also rows of integrations shared with a team you're on.
    // Every other row is left out, and without the grant no rows match.
    readOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'id',
      },
    },
    // Includes rows whose userId is you, if you hold userIntegration.update in any
    // organization. Only the owner: being on a team an integration is shared
    // with gives read access, never this (Trello pdbQfza6). The row to change
    // is looked up through this filter, so a row outside it is "not found".
    updateOne: { rows: { field: 'userId', is: 'self' } },
    // Includes rows whose userId is you, if you hold userIntegration.delete in any
    // organization. Only the owner: being on a team an integration is shared
    // with gives read access, never this (Trello pdbQfza6). The row to change
    // is looked up through this filter, so a row outside it is "not found".
    deleteOne: { rows: { field: 'userId', is: 'self' } },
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
    // userIntegration.create in some organization. The new row's userId must
    // be you. Starting OAuth connects your own account
    authorize: { permission: 'create', values: { userId: 'self' } },
    // No restriction: this runs without a caller (see the reason).
    callback: {
      open: "the provider's redirect; the state token ties it to authorize",
    },
  },
});

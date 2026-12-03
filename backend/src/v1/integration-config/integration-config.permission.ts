import { defineRecipe } from '../../common/permission/recipe';

import { IntegrationConfigEntity } from './entities/integration-config.entity';
import type { IntegrationConfigService } from './integration-config.service';

// Integration configs belong to a user today (user_id), unlike the other
// configs. (Trello RF4uCiqn)
export const integrationConfigRecipe = defineRecipe<
  IntegrationConfigEntity,
  IntegrationConfigService
>({
  resource: 'integrationConfig',
  entity: IntegrationConfigEntity,
  methods: {
    // A write, so nothing is filtered: it is refused unless you hold
    // integrationConfig.createOne in some organization or team. The new row's
    // userId must be you.
    // Question: integration configs are still per user; should they move to the
    // organization like the other configs?
    createOne: { values: { userId: 'self' } },
    // Includes rows whose userId is you, if you hold integrationConfig.readMany
    // in any organization or team. With integrationConfig.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold integrationConfig.readOne
    // in any organization or team. With integrationConfig.readOne.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold
    // integrationConfig.updateOne in any organization or team. With
    // integrationConfig.updateOne.others on an organization, also rows whose
    // userId is any member of it; on a team, only that team's members. Every
    // other row is left out, and without the grant no rows match. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    updateOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold
    // integrationConfig.deleteOne in any organization or team. With
    // integrationConfig.deleteOne.others on an organization, also rows whose
    // userId is any member of it; on a team, only that team's members. Every
    // other row is left out, and without the grant no rows match. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    getCredentialsForInjection: {
      system: 'workers inject the config into a task they run',
    },
  },
});

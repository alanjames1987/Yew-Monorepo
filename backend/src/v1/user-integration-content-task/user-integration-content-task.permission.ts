import { defineRecipe } from '../../common/permission/recipe';

import { UserIntegrationContentTaskEntity } from './entities/user-integration-content-task.entity';
import type { UserIntegrationContentTaskService } from './user-integration-content-task.service';

// Sync tasks belong to the integration's owner. Only workers write them.
// (Trello RF4uCiqn)
export const userIntegrationContentTaskRecipe = defineRecipe<
  UserIntegrationContentTaskEntity,
  UserIntegrationContentTaskService
>({
  resource: 'userIntegrationContentTask',
  entity: UserIntegrationContentTaskEntity,
  methods: {
    // Includes rows whose userId is you, if you hold
    // userIntegrationContentTask.readMany in any organization or team. With
    // userIntegrationContentTask.readMany.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match.
    readMany: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // Includes rows whose userId is you, if you hold
    // userIntegrationContentTask.readOne in any organization or team. With
    // userIntegrationContentTask.readOne.others on a team, also rows of
    // integrations their owners shared with that team. Every other row is left
    // out, and without the grant no rows match.
    readOne: {
      rows: {
        field: 'userId',
        is: 'self',
        withOthers: 'shared',
        integration: 'userIntegrationId',
      },
    },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    recordQueued: { system: 'the task mirror' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    markActive: { system: 'the task mirror' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    markCompleted: { system: 'the task mirror' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    markFailed: { system: 'the task mirror' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    markStalled: { system: 'the task mirror' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    createQueued: { system: 'the polling producer' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    reconcileOrphanedLiveTasks: { system: 'startup reconciliation' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    reconcileStalled: { system: 'scheduled reconciliation' },
  },
});

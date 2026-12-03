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
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    recordQueued: { system: 'the task mirror' },
    markActive: { system: 'the task mirror' },
    markCompleted: { system: 'the task mirror' },
    markFailed: { system: 'the task mirror' },
    markStalled: { system: 'the task mirror' },
    createQueued: { system: 'the polling producer' },
    reconcileOrphanedLiveTasks: { system: 'startup reconciliation' },
    reconcileStalled: { system: 'scheduled reconciliation' },
  },
});

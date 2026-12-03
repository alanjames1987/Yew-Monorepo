import { defineRecipe } from '../../common/permission/recipe';

import { TutorialStatusEntity } from './entities/tutorial-status.entity';
import type { TutorialStatusService } from './tutorial-status.service';

// Tutorial progress is only ever your own. (Trello RF4uCiqn)
export const tutorialStatusRecipe = defineRecipe<
  TutorialStatusEntity,
  TutorialStatusService
>({
  entity: TutorialStatusEntity,
  methods: {
    createOne: { own: 'userId' },
    readMany: { own: 'userId' },
    readOne: { own: 'userId' },
    readMe: { own: 'userId' },
    updateOne: { own: 'userId' },
  },
});

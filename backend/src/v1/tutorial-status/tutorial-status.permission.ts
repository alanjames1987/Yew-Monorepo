import { defineRecipe } from '../../common/permission/recipe';

import { TutorialStatusEntity } from './entities/tutorial-status.entity';
import type { TutorialStatusService } from './tutorial-status.service';

// Tutorial progress is only ever your own. (Trello RF4uCiqn)
export const tutorialStatusRecipe = defineRecipe<
  TutorialStatusEntity,
  TutorialStatusService
>({
  entity: TutorialStatusEntity,
  // No organization: progress is the person's own, the same in every
  // organization they're in
  methods: {
    // Only for yourself, with no grant needed: the new row's userId must be
    // you, or the write is refused.
    createOne: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    readMany: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    readOne: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    readMe: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    updateOne: { own: 'userId' },
  },
});

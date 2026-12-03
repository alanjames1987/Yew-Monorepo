import { defineRecipe } from '../../common/permission/recipe';

import { UserSettingEntity } from './entities/user-setting.entity';
import type { UserSettingService } from './user-setting.service';

// Settings are only ever your own. (Trello RF4uCiqn)
export const userSettingRecipe = defineRecipe<
  UserSettingEntity,
  UserSettingService
>({
  entity: UserSettingEntity,
  methods: {
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    read: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    updateOne: { own: 'userId' },
  },
});

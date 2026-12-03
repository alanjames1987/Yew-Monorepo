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
    read: { own: 'userId' },
    updateOne: { own: 'userId' },
  },
});

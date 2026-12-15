import { defineRecipe } from '../../common/permission/recipe';

import { UserSettingEntity } from './entities/user-setting.entity';
import type { UserSettingService } from './user-setting.service';

// Search settings (Trello RF4uCiqn, 8rgMr2wW). Your own need no grant; an
// admin can choose someone else's configs for them.
export const userSettingRecipe = defineRecipe<
  UserSettingEntity,
  UserSettingService
>({
  resource: 'userSetting',
  entity: UserSettingEntity,
  methods: {
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else.
    read: { own: 'userId' },
    // Only your own rows, with no grant needed: includes rows whose userId is
    // you and nothing else. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    updateOne: { own: 'userId' },
    // Includes rows whose userId is you, if you hold userSetting.readOne in any
    // organization. With userSetting.readOne.others, also everyone in the
    // organizations where you hold it. Every other row is left out, and without
    // the grant no rows match.
    readForUser: {
      permission: 'readOne',
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold userSetting.updateOne in
    // any organization. With userSetting.updateOne.others, also everyone in the
    // organizations where you hold it. Every other row is left out, and without
    // the grant no rows match.
    updateOneForUser: {
      permission: 'updateOne',
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
  },
});

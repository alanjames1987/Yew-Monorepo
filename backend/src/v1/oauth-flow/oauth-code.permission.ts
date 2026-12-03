import { defineRecipe } from '../../common/permission/recipe';

import { OauthCodeEntity } from './entities/oauth-code.entity';
import type { OauthCodeService } from './oauth-code.service';

// One-time OAuth codes. (Trello RF4uCiqn)
export const oauthCodeRecipe = defineRecipe<OauthCodeEntity, OauthCodeService>({
  entity: OauthCodeEntity,
  methods: {
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    redeemOne: { open: 'the token endpoint; the code itself is the proof' },
    deleteExpired: { system: 'cleanup of expired codes' },
  },
});

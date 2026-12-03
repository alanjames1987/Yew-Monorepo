import { defineRecipe } from '../../common/permission/recipe';

import { OauthCodeEntity } from './entities/oauth-code.entity';
import type { OauthCodeService } from './oauth-code.service';

// One-time OAuth codes. (Trello RF4uCiqn)
export const oauthCodeRecipe = defineRecipe<OauthCodeEntity, OauthCodeService>({
  entity: OauthCodeEntity,
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    // No restriction: this runs without a caller (see the reason).
    redeemOne: { open: 'the token endpoint; the code itself is the proof' },
    // No restriction for workers, which see every row. A user calling this is
    // refused before any query runs.
    deleteExpired: { system: 'cleanup of expired codes' },
  },
});

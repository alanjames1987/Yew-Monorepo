import { defineRecipe } from '../../common/permission/recipe';

import { OauthRefreshTokenEntity } from './entities/oauth-refresh-token.entity';
import type { OauthRefreshTokenService } from './oauth-refresh-token.service';

// OAuth refresh tokens belong to the user who consented. (Trello RF4uCiqn)
export const oauthRefreshTokenRecipe = defineRecipe<
  OauthRefreshTokenEntity,
  OauthRefreshTokenService
>({
  resource: 'oauthRefreshToken',
  entity: OauthRefreshTokenEntity,
  methods: {
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    rotateOne: {
      open: 'the token endpoint; the refresh token itself is the proof',
    },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    revokeOne: {
      permission: 'deleteOne',
      rows: { field: 'userId', is: 'self', withOthers: 'members' },
    },
    revokeAllForConsent: { internal: 'OauthConsentService.deleteOne' },
  },
});

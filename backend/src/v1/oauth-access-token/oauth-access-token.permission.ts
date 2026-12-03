import { defineRecipe } from '../../common/permission/recipe';

import { OauthAccessTokenEntity } from './entities/oauth-access-token.entity';
import type { OauthAccessTokenService } from './oauth-access-token.service';

// OAuth access tokens (MCP clients) belong to the user who consented. (Trello
// RF4uCiqn)
export const oauthAccessTokenRecipe = defineRecipe<
  OauthAccessTokenEntity,
  OauthAccessTokenService
>({
  resource: 'oauthAccessToken',
  entity: OauthAccessTokenEntity,
  methods: {
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    validateOne: {
      open: 'the MCP guard resolves a bearer token before there is a caller',
    },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    revokeOne: {
      permission: 'deleteOne',
      rows: { field: 'userId', is: 'self', withOthers: 'members' },
    },
    revokeByToken: {
      internal: 'OauthRefreshTokenService, rotating a refresh token',
    },
    revokeAllForConsent: { internal: 'OauthConsentService.deleteOne' },
  },
});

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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: { through: 'oauthConsentId', table: 'oauth_consent' },
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    // No restriction: this runs without a caller (see the reason).
    validateOne: {
      open: 'the MCP guard resolves a bearer token before there is a caller',
    },
    // Includes rows whose userId is you, if you hold oauthAccessToken.read
    // in any organization. With oauthAccessToken.read.others in an
    // organization, also rows whose userId is any member of it. Every other row
    // is left out, and without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold oauthAccessToken.read
    // in any organization. With oauthAccessToken.read.others in an
    // organization, also rows whose userId is any member of it. Every other row
    // is left out, and without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold oauthAccessToken.delete
    // in any organization. With oauthAccessToken.delete.others in an
    // organization, also rows whose userId is any member of it. Every other row
    // is left out, and without the grant no rows match. The row to change is
    // looked up through this filter, so a row outside it is "not found".
    revokeOne: {
      permission: 'delete',
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeByToken: {
      internal: 'OauthRefreshTokenService, rotating a refresh token',
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeAllForConsent: { internal: 'OauthConsentService.deleteOne' },
  },
});

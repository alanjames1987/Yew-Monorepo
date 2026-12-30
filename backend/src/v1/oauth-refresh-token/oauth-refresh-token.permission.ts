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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: { through: 'oauthConsentId', table: 'oauth_consent' },
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    // No restriction: this runs without a caller (see the reason).
    rotateOne: {
      open: 'the token endpoint; the refresh token itself is the proof',
    },
    // Includes rows whose userId is you, if you hold oauthRefreshToken.read
    // in any organization. With oauthRefreshToken.read.others in an
    // organization, also rows whose userId is any member of it. Every other row
    // is left out, and without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold oauthRefreshToken.read
    // in any organization. With oauthRefreshToken.read.others in an
    // organization, also rows whose userId is any member of it. Every other row
    // is left out, and without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold
    // oauthRefreshToken.delete in any organization. With
    // oauthRefreshToken.delete.others in an organization, also rows whose
    // userId is any member of it. Every other row is left out, and without the
    // grant no rows match. The row to change is looked up through this filter,
    // so a row outside it is "not found".
    revokeOne: {
      permission: 'delete',
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeAllForConsent: { internal: 'OauthConsentService.deleteOne' },
  },
});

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
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    issueOne: { internal: 'the OAuth flow, after the user consents' },
    // No restriction: this runs without a caller (see the reason).
    rotateOne: {
      open: 'the token endpoint; the refresh token itself is the proof',
    },
    // Includes rows whose userId is you, if you hold oauthRefreshToken.readMany
    // in any organization or team. With oauthRefreshToken.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold oauthRefreshToken.readOne
    // in any organization or team. With oauthRefreshToken.readOne.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold
    // oauthRefreshToken.deleteOne in any organization or team. With
    // oauthRefreshToken.deleteOne.others on an organization, also rows whose
    // userId is any member of it; on a team, only that team's members. Every
    // other row is left out, and without the grant no rows match. The row to
    // change is looked up through this filter, so a row outside it is "not
    // found".
    revokeOne: {
      permission: 'deleteOne',
      rows: { field: 'userId', is: 'self', withOthers: 'members' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeAllForConsent: { internal: 'OauthConsentService.deleteOne' },
  },
});

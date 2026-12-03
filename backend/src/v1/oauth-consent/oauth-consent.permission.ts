import { defineRecipe } from '../../common/permission/recipe';

import { OauthConsentEntity } from './entities/oauth-consent.entity';
import type { OauthConsentService } from './oauth-consent.service';

// OAuth consents belong to the user who gave them. (Trello RF4uCiqn)
export const oauthConsentRecipe = defineRecipe<
  OauthConsentEntity,
  OauthConsentService
>({
  resource: 'oauthConsent',
  entity: OauthConsentEntity,
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOne: { internal: 'the OAuth flow, when the signed-in user consents' },
    // Includes rows whose userId is you, if you hold oauthConsent.readMany in
    // any organization or team. With oauthConsent.readMany.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // Includes rows whose userId is you, if you hold oauthConsent.readOne in
    // any organization or team. With oauthConsent.readOne.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match.
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readOneForUserAndClient: {
      internal: 'the OAuth flow, for the signed-in user',
    },
    // Includes rows whose userId is you, if you hold oauthConsent.deleteOne in
    // any organization or team. With oauthConsent.deleteOne.others on an
    // organization, also rows whose userId is any member of it; on a team, only
    // that team's members. Every other row is left out, and without the grant
    // no rows match. The row to change is looked up through this filter, so a
    // row outside it is "not found".
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeAllForClient: { internal: 'OauthClientService.deleteOne' },
  },
});

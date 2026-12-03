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
    createOne: { internal: 'the OAuth flow, when the signed-in user consents' },
    readMany: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    readOneForUserAndClient: {
      internal: 'the OAuth flow, for the signed-in user',
    },
    deleteOne: { rows: { field: 'userId', is: 'self', withOthers: 'members' } },
    revokeAllForClient: { internal: 'OauthClientService.deleteOne' },
  },
});

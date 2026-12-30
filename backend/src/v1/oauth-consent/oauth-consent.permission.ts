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
  // Rows are in one organization, and every query is narrowed to the one
  // the request runs in (Trello ejNdM3Ei)
  organization: 'organizationId',
  methods: {
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    createOne: { internal: 'the OAuth flow, when the signed-in user consents' },
    // Includes rows whose userId is you, if you hold oauthConsent.read in
    // any organization. With oauthConsent.read.others in an organization,
    // also rows whose userId is any member of it. Every other row is left out,
    // and without the grant no rows match.
    readMany: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // Includes rows whose userId is you, if you hold oauthConsent.read in
    // any organization. With oauthConsent.read.others in an organization,
    // also rows whose userId is any member of it. Every other row is left out,
    // and without the grant no rows match.
    readOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    readOneForUserClientAndOrganization: {
      internal: 'the OAuth flow, for the signed-in user',
    },
    isMember: {
      internal: 'the OAuth flow, checking the organization picked on consent',
    },
    // Includes rows whose userId is you, if you hold oauthConsent.delete in
    // any organization. With oauthConsent.delete.others in an organization,
    // also rows whose userId is any member of it. Every other row is left out,
    // and without the grant no rows match. The row to change is looked up
    // through this filter, so a row outside it is "not found".
    deleteOne: {
      rows: { field: 'userId', is: 'self', withOthers: 'organization' },
    },
    // No restriction here: only another service calls this, and that service
    // has already restricted the request (see the reason).
    revokeAllForClient: { internal: 'OauthClientService.deleteOne' },
  },
});

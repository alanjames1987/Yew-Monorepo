import { defineRecipe } from '../../common/permission/recipe';

import { OauthClientEntity } from './entities/oauth-client.entity';
import type { OauthClientService } from './oauth-client.service';

// OAuth clients (MCP apps) register themselves and belong to nobody yet.
// (Trello RF4uCiqn)
export const oauthClientRecipe = defineRecipe<
  OauthClientEntity,
  OauthClientService
>({
  resource: 'oauthClient',
  entity: OauthClientEntity,
  methods: {
    // No restriction: this runs without a caller (see the reason).
    registerOne: {
      open: 'dynamic client registration (RFC 7591) by an MCP app',
    },
    // Not narrowed: every row is included, as long as you hold
    // oauthClient.readMany in any organization or team. Without it, no rows.
    // Question: clients belong to nobody, so anyone with the grant sees all of
    // them. Should a client belong to the organization it was first used in?
    readMany: { all: true },
    // Not narrowed: every row is included, as long as you hold
    // oauthClient.readOne in any organization or team. Without it, no rows.
    readOne: { all: true },
    // No restriction: this runs without a caller (see the reason).
    readOneByClientId: {
      open: 'the OAuth flow looks the app up before anyone logs in',
    },
    // Not narrowed: every row is included, as long as you hold
    // oauthClient.deleteOne in any organization or team. Without it, no rows.
    deleteOne: { all: true },
  },
});

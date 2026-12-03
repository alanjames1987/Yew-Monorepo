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
    registerOne: {
      open: 'dynamic client registration (RFC 7591) by an MCP app',
    },
    // Question: clients belong to nobody, so anyone with the grant sees all of
    // them. Should a client belong to the organization it was first used in?
    readMany: { all: true },
    readOne: { all: true },
    readOneByClientId: {
      open: 'the OAuth flow looks the app up before anyone logs in',
    },
    deleteOne: { all: true },
  },
});

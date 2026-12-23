---
title: Permission Reference
sidebar_label: Permission Reference
---

# Permission Reference

This page lists every permission in Yew Search and what it lets someone do. These are the raw permissions behind the switches on the [Permissions](./permissions.md) page, and the ones you see under **Advanced** on a member's permissions.

A few things apply to all of them:

- Permissions are set per person, in each organization. The organization's owner holds `*` and can always do everything.
- A permission ending in `.others` reaches the things of everyone else in the organization. Without it, the same permission only reaches your own. Holding the `.others` form also gives you the plain one.
- A permission names what it does: `read`, `create`, `update` or `delete` (and a few of their own, like `sync`). Being able to read covers both a list and a single item.
- No permission shows you someone's integrations or their content. Only sharing an integration with a team you're on does that.

| Permission                               | What it does                                                                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*`                                      | Everything in this organization, except giving it to someone else, which only the owner can do. The owner always has it; turning it on is the **Admin** switch. |
| `organization.read`                      | See the organization.                                                                                                                                           |
| `organization.update`                    | Rename the organization.                                                                                                                                        |
| `organizationUser.create`                | Add a person to the organization.                                                                                                                               |
| `organizationUser.read`                  | See the people in the organization.                                                                                                                             |
| `organizationUser.delete`                | Remove a person from the organization. The owner can't be removed.                                                                                              |
| `team.create`                            | Create a team.                                                                                                                                                  |
| `team.read`                              | See the organization's teams.                                                                                                                                   |
| `team.update`                            | Rename a team.                                                                                                                                                  |
| `team.delete`                            | Delete a team. The Main team can't be deleted.                                                                                                                  |
| `teamUser.create`                        | Put a person on a team, including yourself.                                                                                                                     |
| `teamUser.read`                          | See who is on a team.                                                                                                                                           |
| `teamUser.delete`                        | Take a person off a team.                                                                                                                                       |
| `organizationGrant.read`                 | See what everyone in the organization can do.                                                                                                                   |
| `organizationGrant.update`               | Change what other people in the organization can do. Never your own, only giving what you hold, and only `*` can take `*` away.                                 |
| `teamUserIntegration.create`             | Share an integration with a team. Only the integration's owner can share it.                                                                                    |
| `teamUserIntegration.read`               | See which teams an integration is shared with.                                                                                                                  |
| `teamUserIntegration.delete`             | Stop sharing an integration with a team. Only the integration's owner can.                                                                                      |
| `invitation.create`                      | Make a sign-up link that puts someone in the organization and on a team. Also needs `organizationUser.create` and `teamUser.create`.                            |
| `invitation.create.others`               | The same as `invitation.create`. An invitation is always made by you, so there is nothing more to reach.                                                        |
| `invitation.read`                        | See the invitations you made, and copy a link again.                                                                                                            |
| `invitation.read.others`                 | See the invitations anyone in the organization made.                                                                                                            |
| `invitation.delete`                      | Revoke an invitation you made, so its link stops working.                                                                                                       |
| `invitation.delete.others`               | Revoke an invitation anyone in the organization made.                                                                                                           |
| `userSetting.read`                       | See your settings: the configs your searches use.                                                                                                               |
| `userSetting.read.others`                | See the settings of anyone in the organization.                                                                                                                 |
| `userSetting.update`                     | Change your settings.                                                                                                                                           |
| `userSetting.update.others`              | Choose the configs anyone in the organization searches with.                                                                                                    |
| `embeddingConfig.create`                 | Create a vector search (embedding) config.                                                                                                                      |
| `embeddingConfig.read`                   | See the organization's vector search configs.                                                                                                                   |
| `embeddingConfig.update`                 | Change a vector search config.                                                                                                                                  |
| `embeddingConfig.delete`                 | Delete a vector search config.                                                                                                                                  |
| `rerankConfig.create`                    | Create a rerank config.                                                                                                                                         |
| `rerankConfig.read`                      | See the organization's rerank configs.                                                                                                                          |
| `rerankConfig.update`                    | Change a rerank config.                                                                                                                                         |
| `rerankConfig.delete`                    | Delete a rerank config.                                                                                                                                         |
| `ragConfig.create`                       | Create a summary config.                                                                                                                                        |
| `ragConfig.read`                         | See the organization's summary configs.                                                                                                                         |
| `ragConfig.update`                       | Change a summary config.                                                                                                                                        |
| `ragConfig.delete`                       | Delete a summary config.                                                                                                                                        |
| `agentConfig.create`                     | Create an agent config.                                                                                                                                         |
| `agentConfig.read`                       | See the organization's agent configs.                                                                                                                           |
| `agentConfig.update`                     | Change an agent config.                                                                                                                                         |
| `agentConfig.delete`                     | Delete an agent config.                                                                                                                                         |
| `citationConfig.create`                  | Create a citation config.                                                                                                                                       |
| `citationConfig.read`                    | See the organization's citation configs.                                                                                                                        |
| `citationConfig.update`                  | Change a citation config.                                                                                                                                       |
| `citationConfig.delete`                  | Delete a citation config.                                                                                                                                       |
| `integrationConfig.create`               | Save your own setup for an integration type, like your own Google OAuth client for Gmail.                                                                       |
| `integrationConfig.read`                 | See your integration type setups. Secrets are never shown.                                                                                                      |
| `integrationConfig.update`               | Change one of your integration type setups.                                                                                                                     |
| `integrationConfig.delete`               | Delete one of your integration type setups.                                                                                                                     |
| `oauthClient.read`                       | See the apps registered to connect to Yew Search over OAuth, like Claude.                                                                                       |
| `oauthClient.delete`                     | Remove a registered app, so it can no longer connect.                                                                                                           |
| `user.create`                            | Create an account in the organization without an invitation. Also needs `organizationUser.create`, and `teamUser.create` for a team other than Main.            |
| `user.read`                              | See your own account.                                                                                                                                           |
| `user.read.others`                       | See the accounts of everyone in the organization.                                                                                                               |
| `user.update`                            | Change your own name.                                                                                                                                           |
| `user.update.others`                     | Change the name of anyone in the organization.                                                                                                                  |
| `user.delete`                            | Delete your own account.                                                                                                                                        |
| `user.delete.others`                     | Delete the account of anyone in the organization.                                                                                                               |
| `userIntegration.create`                 | Connect an integration of your own.                                                                                                                             |
| `userIntegration.read`                   | See your integrations and those shared with your teams.                                                                                                         |
| `userIntegration.update`                 | Change an integration you own. Shared ones are read-only.                                                                                                       |
| `userIntegration.delete`                 | Delete an integration you own, and its content.                                                                                                                 |
| `userIntegration.sync`                   | Sync an integration you own now, or re-pull everything from its source.                                                                                         |
| `userIntegrationContent.read`            | See and open the content of your integrations and those shared with your teams.                                                                                 |
| `userIntegrationContentTask.read`        | See the sync tasks running and finished for your integrations.                                                                                                  |
| `userIntegrationEmbeddingConfig.create`  | Attach a vector search config to an integration you own, which indexes its content for vector search.                                                           |
| `userIntegrationEmbeddingConfig.read`    | See which vector search configs your integrations use.                                                                                                          |
| `userIntegrationEmbeddingConfig.delete`  | Detach a vector search config from an integration you own.                                                                                                      |
| `userIntegrationEmbeddingConfig.reindex` | Re-index an integration you own with its vector search configs, from the content already stored.                                                                |
| `search.results`                         | Search your integrations and those shared with your teams.                                                                                                      |
| `search.rag`                             | Get a summary of a search.                                                                                                                                      |
| `search.agent`                           | Ask an agent about a search.                                                                                                                                    |
| `searchQuery.read`                       | See your search history and open a past search.                                                                                                                 |
| `searchQuery.read.others`                | See the search history of everyone in the organization.                                                                                                         |
| `ragOutput.read`                         | List the summaries you were given.                                                                                                                              |
| `ragOutput.read.others`                  | List the summaries given to anyone in the organization.                                                                                                         |
| `agentOutput.read`                       | List the agent answers you were given.                                                                                                                          |
| `agentOutput.read.others`                | List the agent answers given to anyone in the organization.                                                                                                     |
| `apiKey.create`                          | Make an API key. It can do exactly what you can.                                                                                                                |
| `apiKey.create.others`                   | The same as `apiKey.create`. A key is always made for yourself.                                                                                                 |
| `apiKey.read`                            | See your API keys. A key itself is only shown once, when it's made.                                                                                             |
| `apiKey.read.others`                     | See the API keys of everyone in the organization.                                                                                                               |
| `apiKey.update`                          | Rename one of your API keys.                                                                                                                                    |
| `apiKey.update.others`                   | Rename an API key of anyone in the organization.                                                                                                                |
| `apiKey.delete`                          | Delete one of your API keys, so it stops working.                                                                                                               |
| `apiKey.delete.others`                   | Delete an API key of anyone in the organization.                                                                                                                |
| `userSession.read`                       | See the places you're signed in.                                                                                                                                |
| `userSession.read.others`                | See where anyone in the organization is signed in.                                                                                                              |
| `userSession.delete`                     | Sign yourself out somewhere.                                                                                                                                    |
| `userSession.delete.others`              | Sign anyone in the organization out somewhere.                                                                                                                  |
| `oauthAccessToken.read`                  | See the access tokens apps hold to act as you.                                                                                                                  |
| `oauthAccessToken.read.others`           | See the access tokens apps hold for anyone in the organization.                                                                                                 |
| `oauthAccessToken.delete`                | Revoke one of your access tokens.                                                                                                                               |
| `oauthAccessToken.delete.others`         | Revoke an access token of anyone in the organization.                                                                                                           |
| `oauthRefreshToken.read`                 | See the refresh tokens apps hold to stay connected as you.                                                                                                      |
| `oauthRefreshToken.read.others`          | See the refresh tokens apps hold for anyone in the organization.                                                                                                |
| `oauthRefreshToken.delete`               | Revoke one of your refresh tokens, so the app has to connect again.                                                                                             |
| `oauthRefreshToken.delete.others`        | Revoke a refresh token of anyone in the organization.                                                                                                           |
| `oauthConsent.read`                      | See the apps you've allowed to connect as you.                                                                                                                  |
| `oauthConsent.read.others`               | See the apps anyone in the organization has allowed to connect.                                                                                                 |
| `oauthConsent.delete`                    | Disconnect an app you've allowed.                                                                                                                               |
| `oauthConsent.delete.others`             | Disconnect an app anyone in the organization has allowed.                                                                                                       |

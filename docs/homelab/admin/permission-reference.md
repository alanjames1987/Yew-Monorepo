---
title: Permission Reference
sidebar_label: Permission Reference
---

# Permission Reference

This page lists every permission in Yew Search and what it lets someone do. These are the raw permissions behind the switches on the [Permissions](./permissions.md) page, and the ones you see under **Advanced** on a member's permissions.

A few things apply to all of them:

- Permissions are set per person, in each organization. The organization's owner holds `*` and can always do everything.
- A permission ending in `.others` reaches the things of everyone else in the organization. Without it, the same permission only reaches your own. Holding the `.others` form also gives you the plain one.
- No permission shows you someone's integrations or their content. Only sharing an integration with a team you're on does that.

| Permission                                 | What it does                                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*`                                        | Everything in this organization, except giving it to someone else, which only the owner can do. The owner always has it; turning it on is the **Admin** switch. |
| `organization.readOne`                     | See the organization.                                                                                                                                           |
| `organization.updateOne`                   | Rename the organization.                                                                                                                                        |
| `organizationUser.createOne`               | Add a person to the organization.                                                                                                                               |
| `organizationUser.readMany`                | List the people in the organization.                                                                                                                            |
| `organizationUser.readOne`                 | See one person's membership in the organization.                                                                                                                |
| `organizationUser.deleteOne`               | Remove a person from the organization. The owner can't be removed.                                                                                              |
| `team.createOne`                           | Create a team.                                                                                                                                                  |
| `team.readMany`                            | List the organization's teams.                                                                                                                                  |
| `team.readOne`                             | See one team.                                                                                                                                                   |
| `team.updateOne`                           | Rename a team.                                                                                                                                                  |
| `team.deleteOne`                           | Delete a team. The Main team can't be deleted.                                                                                                                  |
| `teamUser.createOne`                       | Put a person on a team, including yourself.                                                                                                                     |
| `teamUser.readMany`                        | List who is on a team.                                                                                                                                          |
| `teamUser.readOne`                         | See one person's place on a team.                                                                                                                               |
| `teamUser.deleteOne`                       | Take a person off a team.                                                                                                                                       |
| `organizationGrant.readMany`               | See what everyone in the organization can do.                                                                                                                   |
| `organizationGrant.updateMany`             | Change what other people in the organization can do. Never your own, only giving what you hold, and only `*` can take `*` away.                                  |
| `teamUserIntegration.createOne`            | Share an integration with a team. Only the integration's owner can share it.                                                                                    |
| `teamUserIntegration.readMany`             | See which teams an integration is shared with.                                                                                                                  |
| `teamUserIntegration.deleteOne`            | Stop sharing an integration with a team. Only the integration's owner can.                                                                                      |
| `invitation.createOne`                     | Make a sign-up link that puts someone in the organization and on a team. Also needs `organizationUser.createOne` and `teamUser.createOne`.                      |
| `invitation.createOne.others`              | The same as `invitation.createOne`. An invitation is always made by you, so there is nothing more to reach.                                                     |
| `invitation.readMany`                      | List the invitations you made.                                                                                                                                  |
| `invitation.readMany.others`               | List the invitations anyone in the organization made.                                                                                                           |
| `invitation.readOne`                       | See an invitation you made, and copy its link again.                                                                                                            |
| `invitation.readOne.others`                | See an invitation anyone in the organization made.                                                                                                              |
| `invitation.deleteOne`                     | Revoke an invitation you made, so its link stops working.                                                                                                       |
| `invitation.deleteOne.others`              | Revoke an invitation anyone in the organization made.                                                                                                           |
| `userSetting.readOne`                      | See your settings: the configs your searches use.                                                                                                               |
| `userSetting.readOne.others`               | See the settings of anyone in the organization.                                                                                                                 |
| `userSetting.updateOne`                    | Change your settings.                                                                                                                                           |
| `userSetting.updateOne.others`             | Choose the configs anyone in the organization searches with.                                                                                                    |
| `embeddingConfig.createOne`                | Create a vector search (embedding) config.                                                                                                                      |
| `embeddingConfig.readMany`                 | List the organization's vector search configs.                                                                                                                  |
| `embeddingConfig.readOne`                  | See one vector search config.                                                                                                                                   |
| `embeddingConfig.updateOne`                | Change a vector search config.                                                                                                                                  |
| `embeddingConfig.deleteOne`                | Delete a vector search config.                                                                                                                                  |
| `rerankConfig.createOne`                   | Create a rerank config.                                                                                                                                         |
| `rerankConfig.readMany`                    | List the organization's rerank configs.                                                                                                                         |
| `rerankConfig.readOne`                     | See one rerank config.                                                                                                                                          |
| `rerankConfig.updateOne`                   | Change a rerank config.                                                                                                                                         |
| `rerankConfig.deleteOne`                   | Delete a rerank config.                                                                                                                                         |
| `ragConfig.createOne`                      | Create a summary config.                                                                                                                                        |
| `ragConfig.readMany`                       | List the organization's summary configs.                                                                                                                        |
| `ragConfig.readOne`                        | See one summary config.                                                                                                                                         |
| `ragConfig.updateOne`                      | Change a summary config.                                                                                                                                        |
| `ragConfig.deleteOne`                      | Delete a summary config.                                                                                                                                        |
| `agentConfig.createOne`                    | Create an agent config.                                                                                                                                         |
| `agentConfig.readMany`                     | List the organization's agent configs.                                                                                                                          |
| `agentConfig.readOne`                      | See one agent config.                                                                                                                                           |
| `agentConfig.updateOne`                    | Change an agent config.                                                                                                                                         |
| `agentConfig.deleteOne`                    | Delete an agent config.                                                                                                                                         |
| `citationConfig.createOne`                 | Create a citation config.                                                                                                                                       |
| `citationConfig.readMany`                  | List the organization's citation configs.                                                                                                                       |
| `citationConfig.readOne`                   | See one citation config.                                                                                                                                        |
| `citationConfig.updateOne`                 | Change a citation config.                                                                                                                                       |
| `citationConfig.deleteOne`                 | Delete a citation config.                                                                                                                                       |
| `integrationConfig.createOne`              | Save your own setup for an integration type, like your own Google OAuth client for Gmail.                                                                       |
| `integrationConfig.readMany`               | List your integration type setups. Secrets are never shown.                                                                                                     |
| `integrationConfig.readOne`                | See one of your integration type setups.                                                                                                                        |
| `integrationConfig.updateOne`              | Change one of your integration type setups.                                                                                                                     |
| `integrationConfig.deleteOne`              | Delete one of your integration type setups.                                                                                                                     |
| `oauthClient.readMany`                     | List the apps registered to connect to Yew Search over OAuth, like Claude.                                                                                      |
| `oauthClient.readOne`                      | See one registered app.                                                                                                                                         |
| `oauthClient.deleteOne`                    | Remove a registered app, so it can no longer connect.                                                                                                           |
| `user.createOne`                           | Create an account directly, without an invitation.                                                                                                              |
| `user.readMany`                            | See your own account in the users list.                                                                                                                         |
| `user.readMany.others`                     | List the accounts of everyone in the organization.                                                                                                              |
| `user.readOne`                             | See your own account.                                                                                                                                           |
| `user.readOne.others`                      | See the account of anyone in the organization.                                                                                                                  |
| `user.updateOne`                           | Change your own name.                                                                                                                                           |
| `user.updateOne.others`                    | Change the name of anyone in the organization.                                                                                                                  |
| `user.deleteOne`                           | Delete your own account.                                                                                                                                        |
| `user.deleteOne.others`                    | Delete the account of anyone in the organization.                                                                                                               |
| `userIntegration.createOne`                | Connect an integration of your own.                                                                                                                             |
| `userIntegration.readMany`                 | List your integrations and those shared with your teams.                                                                                                        |
| `userIntegration.readOne`                  | See one of your integrations, or one shared with your teams.                                                                                                    |
| `userIntegration.updateOne`                | Change an integration you own. Shared ones are read-only.                                                                                                       |
| `userIntegration.deleteOne`                | Delete an integration you own, and its content.                                                                                                                 |
| `userIntegration.sync`                     | Sync an integration you own now, or re-pull everything from its source.                                                                                         |
| `userIntegrationContent.readMany`          | List the content of your integrations and those shared with your teams.                                                                                         |
| `userIntegrationContent.readOne`           | Open one piece of that content.                                                                                                                                 |
| `userIntegrationContentTask.readMany`      | See the sync tasks running and finished for your integrations.                                                                                                  |
| `userIntegrationContentTask.readOne`       | See one sync task.                                                                                                                                              |
| `userIntegrationEmbeddingConfig.createOne` | Attach a vector search config to an integration you own, which indexes its content for vector search.                                                           |
| `userIntegrationEmbeddingConfig.readMany`  | See which vector search configs your integrations use.                                                                                                          |
| `userIntegrationEmbeddingConfig.readOne`   | See one of those attachments.                                                                                                                                   |
| `userIntegrationEmbeddingConfig.deleteOne` | Detach a vector search config from an integration you own.                                                                                                      |
| `userIntegrationEmbeddingConfig.reindex`   | Re-index an integration you own with its vector search configs, from the content already stored.                                                                |
| `search.results`                           | Search your integrations and those shared with your teams.                                                                                                      |
| `search.rag`                               | Get a summary of a search.                                                                                                                                      |
| `search.agent`                             | Ask an agent about a search.                                                                                                                                    |
| `searchQuery.readMany`                     | See your search history.                                                                                                                                        |
| `searchQuery.readMany.others`              | See the search history of everyone in the organization.                                                                                                         |
| `searchQuery.readOne`                      | Open one of your past searches.                                                                                                                                 |
| `searchQuery.readOne.others`               | Open a past search of anyone in the organization.                                                                                                               |
| `ragOutput.readMany`                       | List the summaries you were given.                                                                                                                              |
| `ragOutput.readMany.others`                | List the summaries given to anyone in the organization.                                                                                                         |
| `agentOutput.readMany`                     | List the agent answers you were given.                                                                                                                          |
| `agentOutput.readMany.others`              | List the agent answers given to anyone in the organization.                                                                                                     |
| `apiKey.createOne`                         | Make an API key. It can do exactly what you can.                                                                                                                |
| `apiKey.createOne.others`                  | The same as `apiKey.createOne`. A key is always made for yourself.                                                                                              |
| `apiKey.readMany`                          | List your API keys.                                                                                                                                             |
| `apiKey.readMany.others`                   | List the API keys of everyone in the organization.                                                                                                              |
| `apiKey.readOne`                           | See one of your API keys. The key itself is only shown once, when it's made.                                                                                    |
| `apiKey.readOne.others`                    | See an API key of anyone in the organization.                                                                                                                   |
| `apiKey.updateOne`                         | Rename one of your API keys.                                                                                                                                    |
| `apiKey.updateOne.others`                  | Rename an API key of anyone in the organization.                                                                                                                |
| `apiKey.deleteOne`                         | Delete one of your API keys, so it stops working.                                                                                                               |
| `apiKey.deleteOne.others`                  | Delete an API key of anyone in the organization.                                                                                                                |
| `userSession.readMany`                     | List the places you're signed in.                                                                                                                               |
| `userSession.readMany.others`              | List where anyone in the organization is signed in.                                                                                                             |
| `userSession.readOne`                      | See one of your sign-ins.                                                                                                                                       |
| `userSession.readOne.others`               | See a sign-in of anyone in the organization.                                                                                                                    |
| `userSession.deleteOne`                    | Sign yourself out somewhere.                                                                                                                                    |
| `userSession.deleteOne.others`             | Sign anyone in the organization out somewhere.                                                                                                                  |
| `oauthAccessToken.readMany`                | List the access tokens apps hold to act as you.                                                                                                                 |
| `oauthAccessToken.readMany.others`         | List the access tokens apps hold for anyone in the organization.                                                                                                |
| `oauthAccessToken.readOne`                 | See one of your access tokens.                                                                                                                                  |
| `oauthAccessToken.readOne.others`          | See an access token of anyone in the organization.                                                                                                              |
| `oauthAccessToken.deleteOne`               | Revoke one of your access tokens.                                                                                                                               |
| `oauthAccessToken.deleteOne.others`        | Revoke an access token of anyone in the organization.                                                                                                           |
| `oauthRefreshToken.readMany`               | List the refresh tokens apps hold to stay connected as you.                                                                                                     |
| `oauthRefreshToken.readMany.others`        | List the refresh tokens apps hold for anyone in the organization.                                                                                               |
| `oauthRefreshToken.readOne`                | See one of your refresh tokens.                                                                                                                                 |
| `oauthRefreshToken.readOne.others`         | See a refresh token of anyone in the organization.                                                                                                              |
| `oauthRefreshToken.deleteOne`              | Revoke one of your refresh tokens, so the app has to connect again.                                                                                             |
| `oauthRefreshToken.deleteOne.others`       | Revoke a refresh token of anyone in the organization.                                                                                                           |
| `oauthConsent.readMany`                    | List the apps you've allowed to connect as you.                                                                                                                 |
| `oauthConsent.readMany.others`             | List the apps anyone in the organization has allowed to connect.                                                                                                |
| `oauthConsent.readOne`                     | See one app you've allowed.                                                                                                                                     |
| `oauthConsent.readOne.others`              | See an app anyone in the organization has allowed.                                                                                                              |
| `oauthConsent.deleteOne`                   | Disconnect an app you've allowed.                                                                                                                               |
| `oauthConsent.deleteOne.others`            | Disconnect an app anyone in the organization has allowed.                                                                                                       |

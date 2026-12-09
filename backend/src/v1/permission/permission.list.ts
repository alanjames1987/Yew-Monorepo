// Every permission that can be granted (Trello jvDLQgTu).
//
// A permission is `resource.action`, optionally followed by more detail:
//
// - resource is the controller's resource in camelCase (userIntegration)
// - action is the service method (readMany, updateOne, ...)
// - the first two segments decide whether an endpoint can be called at all
// - `.others` widens a user-owned resource from your own records to those of
//   the other members of the grant's organization or team
//
// Permissions belong to teams, never to people: everyone on a team holds
// the team's permissions, and `.others` reaches only the people on that same
// team. `*` is every permission.
//
// This list and the `permission` table must match: a permission is added or
// removed here and in a migration together, and permission.list.spec.ts
// fails if they differ.
export const PERMISSIONS = [
  '*',

  // Owned by the organization
  'organization.readOne',
  'organization.updateOne',

  'organizationUser.createOne',
  'organizationUser.readMany',
  'organizationUser.readOne',
  'organizationUser.deleteOne',

  'team.createOne',
  'team.readMany',
  'team.readOne',
  'team.updateOne',
  'team.deleteOne',

  'teamUser.createOne',
  'teamUser.readMany',
  'teamUser.readOne',
  'teamUser.deleteOne',

  // Seeing and changing a team's permissions. Nothing stops someone giving
  // a team more than they hold (Trello 8rgMr2wW): it's for trying the
  // system out.
  'teamGrant.readMany',
  'teamGrant.updateMany',

  // Sharing an integration with a team (Trello 8rgMr2wW). Only its owner can
  // share or unshare it; everyone has these so they can share their own.
  'teamUserIntegration.createOne',
  'teamUserIntegration.readMany',
  'teamUserIntegration.deleteOne',

  // Invitations to sign up, apart from user.createOne
  // since the invitee chooses their own password. Creating one also needs
  // organizationUser.createOne and teamUser.createOne where it's for. You
  // can revoke your own; `.others` reaches those made by anyone in the
  // organizations where you hold it.
  'invitation.createOne',
  'invitation.createOne.others',
  'invitation.readMany',
  'invitation.readMany.others',
  'invitation.readOne',
  'invitation.readOne.others',
  'invitation.deleteOne',
  'invitation.deleteOne.others',

  // Someone's search settings (Trello 8rgMr2wW). Your own need no
  // permission; `.others` lets an admin choose the configs someone searches
  // with, for everyone in the organizations where they hold it.
  'userSetting.readOne',
  'userSetting.readOne.others',
  'userSetting.updateOne',
  'userSetting.updateOne.others',

  'embeddingConfig.createOne',
  'embeddingConfig.readMany',
  'embeddingConfig.readOne',
  'embeddingConfig.updateOne',
  'embeddingConfig.deleteOne',

  'rerankConfig.createOne',
  'rerankConfig.readMany',
  'rerankConfig.readOne',
  'rerankConfig.updateOne',
  'rerankConfig.deleteOne',

  'ragConfig.createOne',
  'ragConfig.readMany',
  'ragConfig.readOne',
  'ragConfig.updateOne',
  'ragConfig.deleteOne',

  'agentConfig.createOne',
  'agentConfig.readMany',
  'agentConfig.readOne',
  'agentConfig.updateOne',
  'agentConfig.deleteOne',

  'citationConfig.createOne',
  'citationConfig.readMany',
  'citationConfig.readOne',
  'citationConfig.updateOne',
  'citationConfig.deleteOne',

  'integrationConfig.createOne',
  'integrationConfig.readMany',
  'integrationConfig.readOne',
  'integrationConfig.updateOne',
  'integrationConfig.deleteOne',

  'oauthClient.readMany',
  'oauthClient.readOne',
  'oauthClient.deleteOne',

  // Owned by a user
  'user.createOne',
  'user.readMany',
  'user.readMany.others',
  'user.readOne',
  'user.readOne.others',
  'user.updateOne',
  'user.updateOne.others',
  'user.deleteOne',
  'user.deleteOne.others',

  'userIntegration.createOne',
  'userIntegration.createOne.others',
  'userIntegration.readMany',
  'userIntegration.readMany.others',
  'userIntegration.readOne',
  'userIntegration.readOne.others',
  'userIntegration.updateOne',
  'userIntegration.updateOne.others',
  'userIntegration.deleteOne',
  'userIntegration.deleteOne.others',
  'userIntegration.sync',
  'userIntegration.sync.others',

  'userIntegrationContent.readMany',
  'userIntegrationContent.readMany.others',
  'userIntegrationContent.readOne',
  'userIntegrationContent.readOne.others',

  'userIntegrationContentTask.readMany',
  'userIntegrationContentTask.readMany.others',
  'userIntegrationContentTask.readOne',
  'userIntegrationContentTask.readOne.others',

  'userIntegrationEmbeddingConfig.createOne',
  'userIntegrationEmbeddingConfig.createOne.others',
  'userIntegrationEmbeddingConfig.readMany',
  'userIntegrationEmbeddingConfig.readMany.others',
  'userIntegrationEmbeddingConfig.readOne',
  'userIntegrationEmbeddingConfig.readOne.others',
  'userIntegrationEmbeddingConfig.deleteOne',
  'userIntegrationEmbeddingConfig.deleteOne.others',
  'userIntegrationEmbeddingConfig.reindex',
  'userIntegrationEmbeddingConfig.reindex.others',

  'search.results',
  'search.results.others',
  'search.rag',
  'search.rag.others',
  'search.agent',
  'search.agent.others',

  'searchQuery.readMany',
  'searchQuery.readMany.others',
  'searchQuery.readOne',
  'searchQuery.readOne.others',

  'ragOutput.readMany',
  'ragOutput.readMany.others',

  'agentOutput.readMany',
  'agentOutput.readMany.others',

  'apiKey.createOne',
  'apiKey.createOne.others',
  'apiKey.readMany',
  'apiKey.readMany.others',
  'apiKey.readOne',
  'apiKey.readOne.others',
  'apiKey.updateOne',
  'apiKey.updateOne.others',
  'apiKey.deleteOne',
  'apiKey.deleteOne.others',

  'userSession.readMany',
  'userSession.readMany.others',
  'userSession.readOne',
  'userSession.readOne.others',
  'userSession.deleteOne',
  'userSession.deleteOne.others',

  'oauthAccessToken.readMany',
  'oauthAccessToken.readMany.others',
  'oauthAccessToken.readOne',
  'oauthAccessToken.readOne.others',
  'oauthAccessToken.deleteOne',
  'oauthAccessToken.deleteOne.others',

  'oauthRefreshToken.readMany',
  'oauthRefreshToken.readMany.others',
  'oauthRefreshToken.readOne',
  'oauthRefreshToken.readOne.others',
  'oauthRefreshToken.deleteOne',
  'oauthRefreshToken.deleteOne.others',

  'oauthConsent.readMany',
  'oauthConsent.readMany.others',
  'oauthConsent.readOne',
  'oauthConsent.readOne.others',
  'oauthConsent.deleteOne',
  'oauthConsent.deleteOne.others',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// Permissions only an organization's admins should have by default: running
// the organization, and changing its configs
export const ADMIN_ONLY_PERMISSIONS: readonly Permission[] = [
  'organization.updateOne',
  'organizationUser.createOne',
  'organizationUser.deleteOne',
  'team.createOne',
  'team.updateOne',
  'team.deleteOne',
  'teamUser.createOne',
  'teamUser.deleteOne',
  'teamGrant.readMany',
  'teamGrant.updateMany',
  'user.createOne',
  'invitation.createOne',
  'invitation.readMany',
  'invitation.readOne',
  'invitation.deleteOne',
  'oauthClient.deleteOne',
  'embeddingConfig.createOne',
  'embeddingConfig.updateOne',
  'embeddingConfig.deleteOne',
  'rerankConfig.createOne',
  'rerankConfig.updateOne',
  'rerankConfig.deleteOne',
  'ragConfig.createOne',
  'ragConfig.updateOne',
  'ragConfig.deleteOne',
  'agentConfig.createOne',
  'agentConfig.updateOne',
  'agentConfig.deleteOne',
  'citationConfig.createOne',
  'citationConfig.updateOne',
  'citationConfig.deleteOne',
];

// What every organization's Main team starts with: use Yew Search for
// yourself (your own integrations, searches, keys and sessions, and the
// organization's configs) and nothing of anyone else's
export const MEMBER_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) =>
    permission !== '*' &&
    !permission.endsWith('.others') &&
    !ADMIN_ONLY_PERMISSIONS.includes(permission),
);

// Every permission that can be granted (Trello jvDLQgTu).
//
// A permission is `resource.action`, optionally followed by more detail:
//
// - resource is the controller's resource in camelCase (userIntegration)
// - action is the service method (readMany, updateOne, ...)
// - the first two segments decide whether an endpoint can be called at all
// - `.others` widens a user-owned resource from your own records to those of
//   the other members of the organization the grant is in
//
// Permissions belong to a person in an organization (Trello pdbQfza6):
// organization_grant rows, plus MEMBER_PERMISSIONS for every member, plus
// `*` for the organization's owner. `*` is every permission. Teams hold no
// permissions; they only decide which integrations' content you see.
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

  // Seeing and changing what people in the organization can do. Nobody can
  // change their own, give what they don't hold, or take `*` away without
  // holding it (organization-grant.rules.ts, Trello FE0TfPQU).
  'organizationGrant.readMany',
  'organizationGrant.updateMany',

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

  // Integrations and their content: your own, plus those shared with a team
  // you're on (read-only). There's no `.others`: teams are the only way to
  // someone else's content.
  'userIntegration.createOne',
  'userIntegration.readMany',
  'userIntegration.readOne',
  'userIntegration.updateOne',
  'userIntegration.deleteOne',
  'userIntegration.sync',

  'userIntegrationContent.readMany',
  'userIntegrationContent.readOne',

  'userIntegrationContentTask.readMany',
  'userIntegrationContentTask.readOne',

  'userIntegrationEmbeddingConfig.createOne',
  'userIntegrationEmbeddingConfig.readMany',
  'userIntegrationEmbeddingConfig.readOne',
  'userIntegrationEmbeddingConfig.deleteOne',
  'userIntegrationEmbeddingConfig.reindex',

  'search.results',
  'search.rag',
  'search.agent',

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
  'organizationGrant.readMany',
  'organizationGrant.updateMany',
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

// About your own things, but only held when granted: seeing the
// organization's configs (without it, searches use the configs an admin
// chose in your settings), and API keys and app connections. Off by default
// to keep the app simple for people who only search.
export const OPT_IN_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) =>
    /^(embedding|rerank|rag|agent|citation)Config\.read/.test(permission) ||
    /^(apiKey|oauthConsent|oauthAccessToken|oauthRefreshToken)\./.test(
      permission,
    ),
);

// What every member of an organization holds without a grant (Trello
// pdbQfza6): use Yew Search for yourself (your own integrations, searches,
// sessions and settings, and what's shared with your teams) and nothing of
// anyone else's. Checked on every request, so changing this list changes it
// for everyone at once.
export const MEMBER_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) =>
    permission !== '*' &&
    !permission.endsWith('.others') &&
    !ADMIN_ONLY_PERMISSIONS.includes(permission) &&
    !OPT_IN_PERMISSIONS.includes(permission),
);

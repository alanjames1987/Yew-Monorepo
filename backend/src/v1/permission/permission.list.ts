// Every permission that can be granted (Trello jvDLQgTu).
//
// A permission is `resource.action`, optionally followed by more detail:
//
// - resource is the controller's resource in camelCase (userIntegration)
// - action is what it does: create, read, update or delete (plus a few
//   of their own, like sync). One row or many makes no difference: being
//   able to read one means being able to find it in a list, and the other
//   way round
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
  'organization.read',
  'organization.update',

  'organizationUser.create',
  'organizationUser.read',
  'organizationUser.delete',

  'team.create',
  'team.read',
  'team.update',
  'team.delete',

  'teamUser.create',
  'teamUser.read',
  'teamUser.delete',

  // Seeing and changing what people in the organization can do. Nobody can
  // change their own, give what they don't hold, or take `*` away without
  // holding it (organization-grant.rules.ts, Trello FE0TfPQU).
  'organizationGrant.read',
  'organizationGrant.update',

  // Sharing an integration with a team (Trello 8rgMr2wW). Only its owner can
  // share or unshare it; everyone has these so they can share their own.
  'teamUserIntegration.create',
  'teamUserIntegration.read',
  'teamUserIntegration.delete',

  // Invitations to sign up, apart from user.create
  // since the invitee chooses their own password. Creating one also needs
  // organizationUser.create and teamUser.create where it's for. You
  // can revoke your own; `.others` reaches those made by anyone in the
  // organizations where you hold it.
  'invitation.create',
  'invitation.create.others',
  'invitation.read',
  'invitation.read.others',
  'invitation.delete',
  'invitation.delete.others',

  // Someone's search settings (Trello 8rgMr2wW). Your own need no
  // permission; `.others` lets an admin choose the configs someone searches
  // with, for everyone in the organizations where they hold it.
  'userSetting.read',
  'userSetting.read.others',
  'userSetting.update',
  'userSetting.update.others',

  'embeddingConfig.create',
  'embeddingConfig.read',
  'embeddingConfig.update',
  'embeddingConfig.delete',

  'rerankConfig.create',
  'rerankConfig.read',
  'rerankConfig.update',
  'rerankConfig.delete',

  'ragConfig.create',
  'ragConfig.read',
  'ragConfig.update',
  'ragConfig.delete',

  'agentConfig.create',
  'agentConfig.read',
  'agentConfig.update',
  'agentConfig.delete',

  'citationConfig.create',
  'citationConfig.read',
  'citationConfig.update',
  'citationConfig.delete',

  'integrationConfig.create',
  'integrationConfig.read',
  'integrationConfig.update',
  'integrationConfig.delete',

  'oauthClient.read',
  'oauthClient.delete',

  // Owned by a user
  'user.create',
  'user.read',
  'user.read.others',
  'user.update',
  'user.update.others',
  'user.delete',
  'user.delete.others',

  // Integrations and their content: your own, plus those shared with a team
  // you're on (read-only). There's no `.others`: teams are the only way to
  // someone else's content.
  'userIntegration.create',
  'userIntegration.read',
  'userIntegration.update',
  'userIntegration.delete',
  'userIntegration.sync',

  'userIntegrationContent.read',

  'userIntegrationContentTask.read',

  'userIntegrationEmbeddingConfig.create',
  'userIntegrationEmbeddingConfig.read',
  'userIntegrationEmbeddingConfig.delete',
  'userIntegrationEmbeddingConfig.reindex',

  'search.results',
  'search.rag',
  'search.agent',

  'searchQuery.read',
  'searchQuery.read.others',

  'ragOutput.read',
  'ragOutput.read.others',

  'agentOutput.read',
  'agentOutput.read.others',

  'apiKey.create',
  'apiKey.create.others',
  'apiKey.read',
  'apiKey.read.others',
  'apiKey.update',
  'apiKey.update.others',
  'apiKey.delete',
  'apiKey.delete.others',

  'userSession.read',
  'userSession.read.others',
  'userSession.delete',
  'userSession.delete.others',

  'oauthAccessToken.read',
  'oauthAccessToken.read.others',
  'oauthAccessToken.delete',
  'oauthAccessToken.delete.others',

  'oauthRefreshToken.read',
  'oauthRefreshToken.read.others',
  'oauthRefreshToken.delete',
  'oauthRefreshToken.delete.others',

  'oauthConsent.read',
  'oauthConsent.read.others',
  'oauthConsent.delete',
  'oauthConsent.delete.others',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

// Permissions only an organization's admins should have by default: running
// the organization, and changing its configs
export const ADMIN_ONLY_PERMISSIONS: readonly Permission[] = [
  'organization.update',
  'organizationUser.create',
  'organizationUser.delete',
  'team.create',
  'team.update',
  'team.delete',
  'teamUser.create',
  'teamUser.delete',
  'organizationGrant.read',
  'organizationGrant.update',
  'user.create',
  'invitation.create',
  'invitation.read',
  'invitation.delete',
  'oauthClient.delete',
  'embeddingConfig.create',
  'embeddingConfig.update',
  'embeddingConfig.delete',
  'rerankConfig.create',
  'rerankConfig.update',
  'rerankConfig.delete',
  'ragConfig.create',
  'ragConfig.update',
  'ragConfig.delete',
  'agentConfig.create',
  'agentConfig.update',
  'agentConfig.delete',
  'citationConfig.create',
  'citationConfig.update',
  'citationConfig.delete',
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

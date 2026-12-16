// Permissions in plain words (Trello pdbQfza6). Every permission string
// belongs to exactly one bundle; `*` is the Admin switch, outside them all.
// These are only how the page groups them, not roles: the member page turns
// a bundle on or off as a whole, and Advanced shows the raw strings.

export interface Bundle {
  key: string;
  label: string;
  description: string;
  matches: (permission: string) => boolean;
}

const CONFIGS = [
  'embeddingConfig',
  'rerankConfig',
  'ragConfig',
  'agentConfig',
  'citationConfig',
];
const DEVELOPER_RESOURCES = [
  'apiKey',
  'oauthConsent',
  'oauthAccessToken',
  'oauthRefreshToken',
];
const HISTORY_RESOURCES = ['searchQuery', 'ragOutput', 'agentOutput'];

const resourceOf = (permission: string) => permission.split('.')[0];
const actionOf = (permission: string) => permission.split('.')[1] ?? '';
const isOthers = (permission: string) => permission.endsWith('.others');
const isRead = (permission: string) =>
  actionOf(permission).startsWith('read') ||
  resourceOf(permission) === 'search';

const MANAGE_PEOPLE = new Set([
  'organization.updateOne',
  'organizationUser.createOne',
  'organizationUser.deleteOne',
  'team.createOne',
  'team.updateOne',
  'team.deleteOne',
  'teamUser.createOne',
  'teamUser.deleteOne',
  'user.createOne',
]);

// Order matters: the first match wins, and "use" catches the rest
export const BUNDLES: Bundle[] = [
  {
    key: 'history',
    label: "See other people's search history",
    description:
      'The searches, answers and agent runs of everyone in the organization.',
    matches: (p) => isOthers(p) && HISTORY_RESOURCES.includes(resourceOf(p)),
  },
  {
    key: 'invitations',
    label: 'Invite people',
    description:
      "Make sign-up links that put someone in the organization and on a team, and see or revoke anyone's. Inviting also needs Manage members and teams.",
    matches: (p) => resourceOf(p) === 'invitation',
  },
  {
    key: 'accounts',
    label: "Manage other people's accounts",
    description:
      'Edit and delete the accounts, API keys, sessions and app connections of everyone in the organization.',
    matches: (p) => isOthers(p) && resourceOf(p) !== 'userSetting',
  },
  {
    key: 'configs',
    label: 'Manage configs',
    description:
      'Create, change and delete the embedding, rerank, summary, agent and citation configs, and choose which configs each person searches with.',
    matches: (p) =>
      (CONFIGS.includes(resourceOf(p)) && !isRead(p)) ||
      (resourceOf(p) === 'userSetting' && isOthers(p)) ||
      p === 'oauthClient.deleteOne',
  },
  {
    key: 'pick-configs',
    label: 'See and choose configs',
    description:
      "See the organization's configs and choose which ones a search uses. Without this, they search with the configs an admin chose in their settings, and never see them.",
    matches: (p) => CONFIGS.includes(resourceOf(p)) && isRead(p),
  },
  {
    key: 'developer',
    label: 'API keys and app connections',
    description:
      'Make API keys and connect apps like Claude to their account with OAuth. Most people only need search, so leave this off to keep their app simple.',
    matches: (p) => DEVELOPER_RESOURCES.includes(resourceOf(p)),
  },
  {
    key: 'people',
    label: 'Manage members and teams',
    description:
      'Add and remove people, create accounts, and create, rename and delete teams. Someone who can put people on teams can put themselves on any team, and so see everything shared with it.',
    matches: (p) => MANAGE_PEOPLE.has(p),
  },
  {
    key: 'permissions',
    label: 'Change permissions',
    description:
      'Change what other people in the organization can do, giving only what they have themselves. Nobody can change their own.',
    matches: (p) => resourceOf(p) === 'organizationGrant',
  },
  {
    key: 'use',
    label: 'Use Yew Search for themselves',
    description:
      "Connect their own integrations, search them and what's shared with their teams, use answers and agents, and share their integrations with teams.",
    matches: () => true,
  },
];

export function bundleOf(permission: string): Bundle {
  return BUNDLES.find((bundle) => bundle.matches(permission))!;
}

// "use" first: it's what most teams want
export const DISPLAY_ORDER = [
  'use',
  'developer',
  'pick-configs',
  'history',
  'accounts',
  'configs',
  'people',
  'invitations',
  'permissions',
];

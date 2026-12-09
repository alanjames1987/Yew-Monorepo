// Team permissions in plain words (Trello 8rgMr2wW). Every permission string
// belongs to exactly one bundle; `*` is the Admin switch, outside them all.
// The team page turns a bundle on or off as a whole; Advanced shows the raw
// strings.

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
const INTEGRATION_RESOURCES = [
  'userIntegration',
  'userIntegrationContent',
  'userIntegrationContentTask',
  'userIntegrationEmbeddingConfig',
  'search',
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
    key: 'shared-read',
    label: 'See integrations shared with this team',
    description:
      'Read and search the integrations and content teammates share with this team. Nothing shows until its owner shares it.',
    matches: (p) =>
      isOthers(p) && INTEGRATION_RESOURCES.includes(resourceOf(p)) && isRead(p),
  },
  {
    key: 'shared-manage',
    label: 'Manage integrations shared with this team',
    description:
      'Change, sync, re-index and delete the integrations shared with this team.',
    matches: (p) =>
      isOthers(p) && INTEGRATION_RESOURCES.includes(resourceOf(p)),
  },
  {
    key: 'history',
    label: "See teammates' search history",
    description: 'The searches, answers and agent runs of people on this team.',
    matches: (p) => isOthers(p) && HISTORY_RESOURCES.includes(resourceOf(p)),
  },
  {
    key: 'invitations',
    label: 'Invite people',
    description:
      "Make sign-up links that put someone on a team, and see or revoke anyone's. Inviting also needs Manage members and teams.",
    matches: (p) => resourceOf(p) === 'invitation',
  },
  {
    key: 'accounts',
    label: "Manage teammates' accounts",
    description:
      'Edit and delete the accounts, API keys, sessions and app connections of people on this team.',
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
      'Add and remove people, create accounts, and create, rename and delete teams.',
    matches: (p) => MANAGE_PEOPLE.has(p),
  },
  {
    key: 'permissions',
    label: 'Change team permissions',
    description:
      'Change what any team can do, including this one. Only give this to people you trust like an admin.',
    matches: (p) => resourceOf(p) === 'teamGrant',
  },
  {
    key: 'use',
    label: 'Use Yew Search for themselves',
    description:
      'Connect their own integrations, search them, use answers and agents, and share their integrations with teams.',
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
  'shared-read',
  'shared-manage',
  'history',
  'accounts',
  'configs',
  'people',
  'invitations',
  'permissions',
];

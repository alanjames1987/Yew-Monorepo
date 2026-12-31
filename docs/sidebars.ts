import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Homelab users' docs (served at /homelab) - "how do I run and use Canknowpy
// Search". After Installation, the groups follow the web app's own sidebar
// (Search, Configs, Integrations, Admin, Account), so a page in the app and
// its doc are found in the same place.
// Developer/contributor docs (backend/frontend internals, integration
// authoring, observability, style, testing, ADRs) live in their own
// instance - see sidebars-developers.ts.
//
// The add-on pages are listed under Installation, since they are about
// starting containers. Their files stay under add-ons/ because the app
// links to /homelab/add-ons/agent and /homelab/add-ons/web-crawler directly.
const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    'getting-started/getting-started',

    {
      type: 'category',
      label: 'Installation',
      items: [
        'installation/docker',
        'installation/first-time-setup',
        {
          type: 'category',
          label: 'Add-Ons',
          items: ['add-ons/agent', 'add-ons/web-crawler'],
        },
      ],
    },

    {
      type: 'category',
      label: 'Search',
      items: ['search/search', 'search/search-history'],
    },

    {
      type: 'category',
      label: 'Configs',
      items: [
        'configs/embedding-configs',
        'configs/summary-configs',
        'configs/agent-configs',
        'configs/rerank-configs',
        'configs/citation-configs',
      ],
    },

    {
      type: 'category',
      label: 'Integrations',
      items: [
        'integrations/browse-integrations',
        {
          type: 'category',
          label: 'Available Integrations',
          items: [
            'integrations/s3',
            'integrations/asana',
            'integrations/caldav',
            'integrations/confluence',
            'integrations/crawler',
            'integrations/dropbox',
            'integrations/ftp',
            'integrations/forgejo-issues',
            'integrations/gitea-issues',
            'integrations/github-issues',
            'integrations/gitlab-issues',
            'integrations/gmail',
            'integrations/google-calendar',
            'integrations/google-drive',
            'integrations/imap',
            'integrations/jellyfin',
            'integrations/jira',
            'integrations/mattermost',
            'integrations/outlook',
            'integrations/outlook-calendar',
            'integrations/microsoft-teams',
            'integrations/smb',
            'integrations/nextcloud-calendar',
            'integrations/nextcloud-notes',
            'integrations/nextcloud-talk',
            'integrations/notion',
            'integrations/paperless-ngx',
            'integrations/rss',
            'integrations/slack',
            'integrations/trello',
            'integrations/zendesk',
          ],
        },
        'integrations/my-integrations',
        'integrations/tasks',
      ],
    },

    {
      type: 'category',
      label: 'Admin',
      items: [
        'admin/users',
        'admin/organizations',
        'admin/teams',
        'admin/permissions',
        'admin/permission-reference',
      ],
    },

    {
      type: 'category',
      label: 'Account',
      items: [
        'account/settings',
        'account/profile',
        'account/sessions',
        'account/api-keys',
        'account/oauth-tokens',
      ],
    },

    // Business/about content - candidate for moving to the main website
    // instead of the docs site (not yet decided).
    {
      type: 'category',
      label: 'About',
      items: ['license/faq'],
    },
  ],
};

export default sidebars;

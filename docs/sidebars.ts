import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Homelab users' docs (served at /homelab) - "how do I run and use Yew
// Search".
// Developer/contributor docs (backend/frontend internals, integration
// authoring, observability, style, testing, ADRs) live in their own
// instance - see sidebars-developers.ts.
const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    {
      type: 'category',
      label: 'Getting Started',
      items: [
        'getting-started/getting-started',
        'getting-started/server-deployment',
      ],
    },

    {
      type: 'category',
      label: 'Configuration',
      items: [
        'configuration/embeddings-setup',
        'configuration/rag-and-agent-config-setup',
        'cli/list-of-commands',
      ],
    },

    {
      type: 'category',
      label: 'Add-ons',
      items: ['add-ons/agent', 'add-ons/web-crawler'],
    },

    // Business/about content - candidate for moving to the main website
    // instead of the docs site (not yet decided).
    {
      type: 'category',
      label: 'About',
      items: [
        'license/faq',
      ],
    },
  ],
};

export default sidebars;

import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Operator/homelab-user-facing docs - "how do I run and use Yew Search".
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
        'backend/embeddings-setup',
        'backend/rag-and-agent-config-setup',
        'backend/cli/list-of-commands',
      ],
    },

    {
      type: 'category',
      label: 'Add-ons',
      items: ['homelab/add-ons/agent', 'homelab/add-ons/web-crawler'],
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

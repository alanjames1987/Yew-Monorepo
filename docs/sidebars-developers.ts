import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Developer/contributor-facing docs - backend/frontend internals,
// integration authoring, observability, style, testing, and ADRs.
// Operator/homelab-user docs (how to run and use Yew Search) live in the
// default docs instance - see sidebars.ts.
const sidebars: SidebarsConfig = {
  developerSidebar: [
    {
      type: 'category',
      label: 'Getting Started',
      items: [
        'getting-started/architecture',
        'getting-started/local-deployment',
        'getting-started/local-deployment-checklist',
      ],
    },

    {
      type: 'category',
      label: 'Backend',
      items: [
        'backend/getting-started',
        'backend/authorization',
        'backend/permissions',
        'backend/permissions-scenarios',
        'backend/permission-recipes',
        'backend/module',
        'backend/controller',
        'backend/dto',
        'backend/service',
        'backend/search-architecture',
        'backend/data-storage/entity',
        {
          type: 'category',
          label: 'CLI',
          items: [
            'backend/cli/writing-commands',
          ],
        },
      ],
    },

    {
      type: 'category',
      label: 'Frontend',
      items: [
        'frontend/getting-started',
        'frontend/component-library',
        'frontend/page-structure',
        'frontend/event-handling',
        'frontend/url-state',
        'frontend/api-integration',
      ],
    },

    {
      type: 'category',
      label: 'Integration',
      items: [
        'integration/writing-integrations',
        'integration/oauth',
        'integration/idempotency',
      ],
    },

    {
      type: 'category',
      label: 'Migration',
      items: [
        'migration/README',
      ],
    },

    {
      type: 'category',
      label: 'CI/CD',
      items: [
        'ci_cd/README',
      ],
    },

    {
      type: 'category',
      label: 'Observability',
      items: [
        'observability/README',
        'observability/error',
        'observability/log',
        'observability/metric',
        'observability/trace',
      ],
    },

    {
      type: 'category',
      label: 'Testing',
      items: [
        'testing/README',
      ],
    },

    {
      type: 'category',
      label: 'Style',
      items: [
        {
          type: 'doc',
          id: 'style/README',
          label: 'Style Guide',
        },
        {
          type: 'doc',
          id: 'style/markdown',
          label: 'Docs and Comments',
        },
      ],
    },

    {
      type: 'category',
      label: 'Why We Picked What We Picked',
      items: [
        'what-we-picked/why-postgres',
        'what-we-picked/why-cookies',
        'what-we-picked/why-hash-routing',
        'what-we-picked/why-calver',
      ],
    },

    {
      type: 'category',
      label: 'Roadmap',
      items: [
        'roadmap/README',
        'roadmap/detailed-roadmap',
        'roadmap/operations-roadmap',
      ],
    },

    {
      type: 'doc',
      id: 'other-companies/company-inspiration',
      label: 'Companies That Inspire Us',
    },
  ],
};

export default sidebars;

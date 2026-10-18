import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    {
      type: 'category',
      label: 'Getting Started',
      items: [
        'getting-started/getting-started',
        'getting-started/local-deployment',
        'getting-started/local-deployment-checklist',
        'getting-started/server-deployment',
        'getting-started/create-users',
        'getting-started/architecture',
      ],
    },

    // backend
    {
      type: 'category',
      label: 'Backend',
      items: [
        'backend/getting-started',
        'backend/authorization',
        'backend/permissions',
        'backend/module',
        'backend/controller',
        'backend/dto',
        'backend/service',
        'backend/search-architecture',
        'backend/rag-and-agent-config-setup',
        'backend/data-storage/entity',
        {
          type: 'category',
          label: 'CLI',
          items: [
            'backend/cli/writing-commands',
            'backend/cli/list-of-commands',
          ],
        },
      ],
    },

    // frontend

    {
      type: 'category',
      label: 'Frontend',
      items: [
        'frontend/getting-started',
        'frontend/component-library',
        'frontend/page-structure',
        'frontend/event-handling',
        'frontend/api-integration',
      ],
    },

    // integration

    {
      type: 'category',
      label: 'Integration',
      items: [
        'integration/writing-integrations',
        'integration/oauth',
        'integration/idempotency',
        // 'integration/plan/plan-short',
        // 'integration/plan/plan',
      ],
    },

    // migration

    {
      type: 'category',
      label: 'Migration',
      items: [
        'migration/README',
      ],
    },

    // CI/CD Deployment

    {
      type: 'category',
      label: 'CI/CD',
      items: [
        'ci_cd/README',
      ],
    },

    // observability

    {
      type: 'category',
      label: 'Observability',
      items: [
        'observability/error',
        'observability/log',
        'observability/metric',
        'observability/trace',
        'observability/plan/plan',
      ],
    },

    // style

    {
      type: 'doc',
      id: 'style/README',
      label: 'Style',
    },

    // roadmap

    {
      type: 'doc',
      id: 'roadmap/README',
      label: 'Roadmap',
    },

    {
      type: 'category',
      label: 'Why We Picked What We Picked',
      items: [
        'what-we-picked/why-postgres',
        'what-we-picked/why-cookies',
        'what-we-picked/why-hash-routing',
        'what-we-picked/why-calver',
        'what-we-picked/why-generalized-permissions',
      ],
    },

    // companies

    {
      type: 'doc',
      id: 'other-companies/company-inspiration',
      label: 'Companies that Inspire Us',
    },

    // license

    {
      type: 'doc',
      id: 'license/faq',
      label: 'License FAQ',
    },
  ],
};

export default sidebars;

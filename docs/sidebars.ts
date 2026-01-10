import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    {
      type: 'doc',
      id: 'getting-started',
      label: 'Getting Started',
    },
    {
      type: 'doc',
      id: 'architecture',
      label: 'Architecture',
    },

    {
      type: 'category',
      label: 'Why We Picked What We Picked',
      items: [
        'what-we-picked/why-postgres',
        'what-we-picked/why-cookies',
      ],
    },

    // backend
    {
      type: 'category',
      label: 'Backend Standards',
      items: [
        'backend/authorization',
        'backend/controller',
        'backend/dto',
        'backend/module',
        'backend/service',
        'backend/data-storage/entity',
      ],
    },
    {
      type: 'category',
      label: 'CLI',
      items: [
        'backend/cli/writing-commands',
      ],
    },

    // frontend

    {
      type: 'category',
      label: 'Frontend',
      items: [
        'frontend/README',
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
        'integration/plan/plan-short',
        'integration/plan/plan',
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

    // companies

    {
      type: 'doc',
      id: 'other-companies/company-inspiration',
      label: 'Other Company Inspiration',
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

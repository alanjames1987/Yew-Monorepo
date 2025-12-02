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

    // backend
    {
      type: 'category',
      label: 'Backend Standards',
      items: [
        'backend/README',
        'backend/authorization',
        'backend/controller',
        'backend/dto',
        'backend/module',
        'backend/service',
        'backend/controller',
      ],
    },
    {
      type: 'category',
      label: 'CLI',
      items: [
        'backend/cli/commands',
      ],
    },
    {
      type: 'category',
      label: 'Database / Storage',
      items: [
        'backend/data-storage/why-postgres',
        'backend/data-storage/entity',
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
        'integration/README',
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
        'observability/README',
        'observability/error',
        'observability/log',
        'observability/metric',
        'observability/trace',
        'observability/plan/plan',
      ],
    },

    // roadmap

    {
      type: 'doc',
      id: 'roadmap/README',
      label: 'Roadmap',
    },
  ],
};

export default sidebars;

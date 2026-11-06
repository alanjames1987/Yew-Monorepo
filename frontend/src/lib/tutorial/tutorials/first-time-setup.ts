// The tutorial's content, separate from the engine and the adapter -
// changing what this walkthrough says or does never touches either.

import type { Tutorial } from '../core';
import WelcomeStep from '$lib/components/tutorial/WelcomeStep.svelte';

export const firstTimeSetup: Tutorial = {
  id: 'firstTimeSetup',
  blocking: false,
  steps: [
    {
      id: 'welcome',
      title: 'Welcome to Yew Search',
      description:
        "Let's walk through the two things worth setting up first: connecting a data source, and enabling semantic search over it.",
      component: WelcomeStep,
      // No `element` - this step has nothing to spotlight, renders centered.
    },
    {
      id: 'connect-integration',
      title: 'Connect your first source',
      description:
        'Pick any of these and click "Add Integration" - Gmail, one of your own websites, or an FTP server all work.',
      element: 'integration-title',
      route: '/integration',
    },
    {
      id: 'create-embedding-config',
      title: 'Enable semantic search',
      description:
        'An embedding config is what powers semantic (vs. just keyword) search. Click here to create one - Ollama works without any API key if you want to try it locally first.',
      element: 'create-embedding-config-button',
      route: '/embedding-config',
    },
  ],
};

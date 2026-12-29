import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  title: 'Yew Search',
  tagline: 'Your privacy focused personal search engine.',
  favicon: 'img/favicon.ico',

  headTags: [
    {
      tagName: 'link',
      attributes: { rel: 'icon', type: 'image/svg+xml', href: '/img/favicon.svg' },
    },
    {
      tagName: 'link',
      attributes: { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/img/favicon-32x32.png' },
    },
    {
      tagName: 'link',
      attributes: { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/img/favicon-16x16.png' },
    },
    {
      tagName: 'link',
      attributes: { rel: 'apple-touch-icon', sizes: '180x180', href: '/img/apple-touch-icon.png' },
    },
    // Matomo, self-hosted at analytics.yewsearch.com (site 2 is the docs).
    // This tracks the first page view; src/clientModules/matomo.ts tracks
    // the client-side page changes after it.
    {
      tagName: 'script',
      attributes: {},
      innerHTML: `
        var _paq = window._paq = window._paq || [];
        _paq.push(['trackPageView']);
        _paq.push(['enableLinkTracking']);
        (function() {
          var u="https://analytics.yewsearch.com/";
          _paq.push(['setTrackerUrl', u+'matomo.php']);
          _paq.push(['setSiteId', '2']);
          var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
          g.async=true; g.src=u+'matomo.js'; s.parentNode.insertBefore(g,s);
        })();
      `,
    },
  ],

  clientModules: ['./src/clientModules/matomo.ts'],

  future: {
    // Spelled out instead of `v4: true`: Docusaurus 3.10 added two flags to
    // that shortcut which change how the docs build - Faster (Rspack/SWC,
    // needs the extra @docusaurus/faster package) and turning off MDX 1
    // compatibility (which rejects the HTML comments some pages use). These
    // are the v4 flags 3.9 had.
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
      useCssCascadeLayers: true,
      siteStorageNamespacing: true,
      fasterByDefault: false,
      mdx1CompatDisabledByDefault: false,
    },
  },

  url: 'https://docs.yewsearch.com',
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  // organizationName: 'alanjames1987',
  // projectName: 'yew-monorepo',

  onBrokenLinks: 'warn',

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        // Homelab users' docs: installing, configuring and running Yew.
        // Developer docs are the separate 'developers' instance below.
        docs: {
          path: 'homelab',
          routeBasePath: 'homelab',
          sidebarPath: './sidebars.ts',
          // No editUrl while the GitHub repo is private - every "Edit this
          // page" link would 404 for readers. When it's public, restore:
          //   editUrl: 'https://github.com/alanjames1987/Yew-Monorepo/edit/main/docs/',
        },
        // No blog for now: the sample posts the template shipped with are
        // gone. It comes back later as the releases page.
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'developers',
        path: 'developer-docs',
        routeBasePath: 'dev',
        sidebarPath: './sidebars-developers.ts',
        // See the editUrl note on the homelab docs above.
      },
    ],
  ],

  themeConfig: {
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'Yew Search',
      logo: {
        alt: 'Yew Search Logo',
        src: 'img/logo.svg',
        srcDark: 'img/logo-dark.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'tutorialSidebar',
          position: 'left',
          label: 'Homelab',
        },
        {
          type: 'docSidebar',
          docsPluginId: 'developers',
          sidebarId: 'developerSidebar',
          position: 'left',
          label: 'Developers',
        },
        {
          // The live API reference (Swagger), served by the backend itself.
          href: 'https://api.yewsearch.com/docs',
          position: 'left',
          label: 'API',
        },
        {
          // Yew Search running over these docs, open to anyone.
          href: 'https://answers.yewsearch.com',
          position: 'left',
          label: 'Ask a Question',
        },
      ],
    },
    footer: {
      links: [
        {
          title: 'Yew Search',
          items: [
            {
              label: 'Homelab',
              to: '/homelab/getting-started',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Canknowpy LLC`
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

import { defineConfig } from "astro/config";

import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";

import icon from "astro-icon";
import node from "@astrojs/node";

// https://astro.build/config
export default defineConfig({
  site: "https://www.canknowpy.com",
  // The launch post was published as announcing-yew-search, before the rename
  redirects: {
    "/blog/announcing-yew-search": "/blog/announcing-canknowpy",
  },
  integrations: [
    mdx(),
    // The Integrations page renders on each request, so the sitemap has to
    // be told about it
    sitemap({ customPages: ["https://www.canknowpy.com/integrations"] }),
    icon(),
  ],
  // Static, except pages that say `prerender = false` (the Integrations
  // pages), which Node renders on request
  output: "static",
  adapter: node({ mode: "standalone" }),
  // Astro 7's HTML compression drops the space before and after an inline
  // link that starts on its own line ("See the<a>licensing page</a>for").
  // The pages are small, so keep the HTML as written.
  compressHTML: false,
  devToolbar: {
    enabled: false,
  },
  server: {
    host: '0.0.0.0',
    port: 8443,
    // The production container serves the site with `astro preview`, which
    // (since Astro 6) answers 403 to any hostname not listed here.
    allowedHosts: ['canknowpy.com', 'www.canknowpy.com'],
  }
});

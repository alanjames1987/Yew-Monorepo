import { defineConfig } from "astro/config";

import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";

import icon from "astro-icon";

// https://astro.build/config
export default defineConfig({
  site: "https://www.yewsearch.com",
  integrations: [mdx(), sitemap(), icon()],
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
    allowedHosts: ['yewsearch.com', 'www.yewsearch.com'],
  }
});

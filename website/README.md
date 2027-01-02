# Website

The Canknowpy marketing site at https://www.canknowpy.com, built with
[Astro](https://astro.build/) and Tailwind.

## Layout

| Path                | What it is                                              |
| ------------------- | ------------------------------------------------------- |
| `src/pages/`        | One file per page; `blog/` renders the blog at `/blog`  |
| `src/pages/_archive/` | Old pages, kept but not routed                        |
| `src/content/blog/` | Blog posts, named `<epoch ms>-<slug>.md` (see `src/content.config.ts`) |
| `src/components/`   | Shared Astro components                                 |
| `src/layouts/`      | The page layout                                         |
| `src/config.ts`     | Site name, URL and the outbound links                   |
| `public/`           | Static files copied into the build as-is                |

## Run It

```bash
npm install
npm run dev
```

The dev server runs on http://localhost:8443 (set in `astro.config.mjs`).
`npm run build` writes the site to `dist/`, and `npm run preview` serves that
build on the same port.

Most pages are built ahead of time. The Integrations pages (`/integrations` and
`/integrations/<name>`) render on each request from the live API's list of
integrations (`GET /v1/integration`, which needs no sign-in), cached for five
minutes. So a backend release that adds or changes an integration shows up
without rebuilding the website. If the API can't be reached, they show the last
list they loaded, or a "can't be loaded" message.

## Configuration

`src/config.ts` reads these at build time, each with a default:

| Var                       | Default                                           |
| ------------------------- | ------------------------------------------------- |
| `PUBLIC_GET_STARTED_URL`  | `https://docs.canknowpy.com/homelab/getting-started/` |
| `PUBLIC_DOCS_URL`         | `https://docs.canknowpy.com`                      |
| `PUBLIC_API_DOCS_URL`     | `https://api.canknowpy.com/docs`                  |
| `PUBLIC_GITHUB_URL`       | `https://github.com/canknowpy/canknowpy` (top menu and footer) |
| `PUBLIC_DISCORD_URL`      | empty (not used by any page yet)                  |

The Integrations pages also read this one when they render, not at build time:

| Var           | Default                     |
| ------------- | --------------------------- |
| `CANKNOWPY_API_URL` | `https://api.canknowpy.com` |

## Docker

The site ships as a Docker image built from `Dockerfile` in this directory.
The image builds the site and serves it with Astro's Node server
(`@astrojs/node`, standalone), on port 8443.

The `VERSION_TAG` build argument is written to `/version.json` and set as
`VERSION` in the container. On startup `push-version.js` logs that version to
Loki if `LOKI_URL` is set, and does nothing otherwise.

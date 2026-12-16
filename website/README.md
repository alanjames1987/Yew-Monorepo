# Website

The Yew Search marketing site at https://www.yewsearch.com, built with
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

## Configuration

`src/config.ts` reads these at build time, each with a default:

| Var                       | Default                                           |
| ------------------------- | ------------------------------------------------- |
| `PUBLIC_GET_STARTED_URL`  | `https://docs.yewsearch.com/homelab/getting-started/` |
| `PUBLIC_DOCS_URL`         | `https://docs.yewsearch.com`                      |
| `PUBLIC_API_DOCS_URL`     | `https://api.yewsearch.com/docs`                  |
| `PUBLIC_GITHUB_URL`       | empty (not used by any page yet)                  |
| `PUBLIC_DISCORD_URL`      | empty (not used by any page yet)                  |

## Docker

The site ships as a Docker image built from `Dockerfile` in this directory.
The image builds the site and serves it with `astro preview`, so it listens on
port 8443 from `astro.config.mjs`. `astro preview` answers 403 to any hostname
not in `allowedHosts` there (`yewsearch.com` and `www.yewsearch.com`).

The `VERSION_TAG` build argument is written to `/version.json` and set as
`VERSION` in the container. On startup `push-version.js` logs that version to
Loki if `LOKI_URL` is set, and does nothing otherwise.

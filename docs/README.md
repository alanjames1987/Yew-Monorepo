# Docs

The Yew Search documentation site at https://docs.yewsearch.com, built with
[Docusaurus](https://docusaurus.io/).

## What's in It

| Path                      | Route      | Sidebar                  | What it is                                          |
| ------------------------- | ---------- | ------------------------ | --------------------------------------------------- |
| `homelab/`                | `/homelab` | `sidebars.ts`            | For people running Yew: install, configure, use     |
| `developer-docs/`         | `/dev`     | `sidebars-developers.ts` | For contributors: backend, frontend, integrations   |
| `blog/`                   | `/blog`    | none                     | The blog (still Docusaurus's sample posts)          |
| `src/pages/index.tsx`     | `/`        | none                     | The landing page                                    |

Both doc sets are configured in `docusaurus.config.ts`: the homelab docs
through the classic preset, the developer docs as a second
`@docusaurus/plugin-content-docs` instance with the id `developers`. A new
page only shows in the navigation once it's added to its sidebar file.

## Run It

```bash
npm install
npm run start
```

The dev server runs on http://localhost:3000 and reloads as you edit.

`npm run build` writes the static site to `build/`, and `npm run serve`
serves that build. `npm run typecheck` type checks the config and pages.

## Docker

The site ships as a Docker image built from `Dockerfile` in this directory.
The image builds the site and serves it with `docusaurus serve` on port
3000.

The `VERSION_TAG` build argument is written to `/version.json` and set as
`VERSION` in the container. On startup `push-version.js` logs that version
to Loki if `LOKI_URL` is set, and does nothing otherwise.

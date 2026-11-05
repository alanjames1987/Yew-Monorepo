# Yew Search Monorepo

Yew Search is a privacy-focused personal search engine that lets users connect external services (for example Gmail and Slack) and search their data in one place.

Yew Search is self-hosted first, plugin-driven, and built for strong privacy controls with server-side sessions and encrypted integration credentials.

## Documentation

Primary docs site: **https://developers.yewsearch.com**

If you are getting started, contributing, or deploying Yew Search, begin there.

To run the docs site locally:

```bash
cd docs
npm install
npm run start
```

The docs will be available at `http://localhost:3000`.

For the full step-by-step guide including troubleshooting and OAuth setup, see
[`docs/docs/getting-started/local-development.md`](docs/docs/getting-started/local-development.md).

## Project Status

Yew Search is currently in **pre-alpha**. Deployment and onboarding workflows are actively evolving.

## Monorepo Structure

- `backend`: NestJS API, authentication, integrations, polling, and search
- `frontend`: Svelte web application
- `docs`: documentation source
- `website`: marketing website
- `infra`: infrastructure and deployment configuration
- `observability`: monitoring stack and configuration
- `lab`: experiments and prototypes
- `plans`: planning artifacts and roadmap support files
- `branding`: brand assets

## Agent Tooling Prerequisites

If an AI agent is working in this repo and needs to notify you of
progress, it uses Nextcloud Talk (see
`ai/skills/message-nextcloud/SKILL.md`) - the primary channel. This
needs no extra tooling, just credentials in a `.env-nextcloud` file at
the repo root (gitignored - not committed): `NC_SERVER`, `NC_EMAIL`,
`NC_PASSWORD` (a Nextcloud **app password**, not your account password),
and `NC_COMMUNICATE_WITH_USERNAME`.

Home Assistant notifications (see
`ai/skills/notify-home-assistant/SKILL.md`) are superseded but still
supported if explicitly requested - that needs `hass-cli` installed and
credentials in a `.env-hass` file at the repo root (also gitignored):

```bash
pip install homeassistant-cli
```

Both are unrelated to running Yew Search itself - skip them if you're not
using the agentic local-dev workflow (`plans/agentic.md`).

## Architecture at a Glance

- Backend: NestJS monolith
- Database: PostgreSQL
- Session store: Redis
- Integrations: plugin architecture with task-based synchronization
- Observability: structured logs, metrics, and traces

## License

Yew Search uses a Fair-Code licensing model. See:

- `LICENSE.md`
- `LICENSE_COMMERCIAL.md`
- `docs/docs/license/faq.md`

## Quick Links

- Docs: https://developers.yewsearch.com
- Architecture: https://developers.yewsearch.com/getting-started/architecture
- Installation: https://developers.yewsearch.com/getting-started/installation
- Roadmap: https://developers.yewsearch.com/roadmap

<!--

# Story

You struggle with completing task that come so easy to everyone else. You struggle to drink enough water and often forget to eat. Household chores tend to pile up around you and you struggle to break down the task in to manageable steps.

It makes you feel overwhelmed and triggers episodes of depression and anxiety.

If only you had a buddy or friend to complete all these task with.

You think this as you are carving a cute animal figure into a piece of yew wood.

As soon as you finish carving your cute little yew wood creature it comes to life. Now it's your responsibility to help Yew survive by completing the your everyday task together, helping each other along the way.

-->
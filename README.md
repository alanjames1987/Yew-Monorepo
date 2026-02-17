# Yew Search Monorepo

Yew Search is a privacy-focused personal search engine that lets users connect external services (for example Gmail and Slack) and search their data in one place.

Yew Search is self-hosted first, plugin-driven, and built for strong privacy controls with server-side sessions and encrypted integration credentials.

## Documentation

Primary docs site: **https://developers.yewsearch.com**

If you are getting started, contributing, or deploying Yew Search, begin there.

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

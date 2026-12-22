# Yew Search Monorepo

Yew Search is a self-hosted search engine for your own data. It copies content from the places you keep it (Gmail, Outlook, Google Calendar, Google Drive, Dropbox, Trello, Jira, Confluence, Asana, Zendesk, Salesforce, Notion, GitHub, GitLab and Gitea issues, Slack, Microsoft Teams, Mattermost, Nextcloud Talk, Notes and Calendar, Paperless-ngx, RSS, Jellyfin subtitles, network shares, S3 buckets, FTP servers and websites) into one index on your own hardware, and lets you search all of it from one search box. Integrations marked Beta in the app are still in early testing.

Several people can share one install: organizations and teams, integrations shared with a team, and permissions an admin sets for each person.

On top of search it can write a summary of your top results with links to its sources, run an agent for questions one search can't answer, and serve an MCP server so other AI tools can search your data with an API key. The AI models can be your own, self-hosted on Ollama or a similar server, or a hosted provider.

![A search in Yew Search: the summary streams in above the results and cites the page it used](docs/static/img/search-demo.gif)

The [docs](https://docs.yewsearch.com/homelab/getting-started/) have a short video for each setup step, from creating the first user to connecting Claude over MCP.

## Install

Yew Search runs with Docker Compose. Follow [Install With Docker](https://docs.yewsearch.com/homelab/installation/docker), then [First-Time Setup](https://docs.yewsearch.com/homelab/installation/first-time-setup) to create your first user.

## Documentation

Docs site: **https://docs.yewsearch.com**

- [Homelab docs](https://docs.yewsearch.com/homelab/getting-started/): installing and using Yew Search
- [Developer docs](https://docs.yewsearch.com/dev/getting-started/architecture): architecture, backend and frontend standards, integrations, testing and the roadmap

The source is in `docs/`: `docs/homelab` and `docs/developer-docs`. To run the docs site locally:

```bash
cd docs
npm install
npm run start
```

It opens at `http://localhost:3000`.

To run Yew Search itself for development, see [Local Deployment](https://docs.yewsearch.com/dev/getting-started/local-deployment).

## Project Status

Yew Search is in **alpha**. Expect changes between releases, and back up your data before you upgrade.

The self-hosted homelab version and the knowledge engine features (summaries, the agent and MCP) have shipped. Organizations, teams, invitations and permissions have shipped. The hosted business tier, and API keys with narrower permissions than their owner, are in progress. See the [roadmap](https://docs.yewsearch.com/dev/roadmap).

## Monorepo Structure

- `backend`: NestJS API, authentication, permissions, integrations, syncing, search and the MCP server
- `frontend`: Svelte web app
- `agent`: the optional agent add-on, a separate Node service
- `proxy`: Tor proxy for the optional web crawler add-on
- `docs`: documentation site (Docusaurus)
- `website`: marketing website (Astro)
- `answers`: answers.yewsearch.com, Yew Search answering questions from its own docs
- `observability`: Grafana dashboards and data sources, and the scripts that upload them
- `ai`: instructions and skills for AI coding agents (`CLAUDE.md`, `AGENTS.md` and `GEMINI.md` point here)
- `lab`: scripted tests and experiments against a running system
- `branding`: brand assets

Deployment code (homelab, AWS and Hetzner) lives in a separate repository.

## Architecture at a Glance

- Backend: one NestJS application. The same image runs the API and the integration workers together, or separately with `PURPOSE=api` and `PURPOSE=integration`.
- Frontend: Svelte 5 single-page app.
- Data: PostgreSQL for everything Yew Search stores, OpenSearch for the search index (keyword and vector), and Hatchet as the task queue for integration syncs.
- Integrations: self-contained plugins with task-based syncing.
- Optional add-ons: the agent, and the web crawler (a headless browser plus a Tor proxy).
- Observability: structured logs, Prometheus metrics and OpenTelemetry traces.

A basic homelab install is five containers: Postgres, OpenSearch, Hatchet, the backend and the frontend. See [Install With Docker](https://docs.yewsearch.com/homelab/installation/docker).

## License

Yew Search uses a fair-code licensing model. See:

- `LICENSE.md`
- `LICENSE_COMMERCIAL.md`
- [License FAQ](https://docs.yewsearch.com/homelab/license/faq)

## Quick Links

- Docs: https://docs.yewsearch.com
- Getting started: https://docs.yewsearch.com/homelab/getting-started/
- Installation: https://docs.yewsearch.com/homelab/installation/docker
- Architecture: https://docs.yewsearch.com/dev/getting-started/architecture
- Roadmap: https://docs.yewsearch.com/dev/roadmap
- Try it on the docs: https://answers.yewsearch.com

<!--

# Story

You struggle with completing task that come so easy to everyone else. You struggle to drink enough water and often forget to eat. Household chores tend to pile up around you and you struggle to break down the task in to manageable steps.

It makes you feel overwhelmed and triggers episodes of depression and anxiety.

If only you had a buddy or friend to complete all these task with.

You think this as you are carving a cute animal figure into a piece of yew wood.

As soon as you finish carving your cute little yew wood creature it comes to life. Now it's your responsibility to help Yew survive by completing the your everyday task together, helping each other along the way.

-->
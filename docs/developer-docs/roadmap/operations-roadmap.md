# Operations Roadmap

This is deliberately separate from the [Roadmap](./README.md) and [Detailed Roadmap](./detailed-roadmap.md). Those describe the product - what Yew Search does for the people using it. This page describes the supporting software needed to actually *run and understand* Yew Search as a service: observing whether the system is healthy, and understanding whether anyone is actually using the marketing/docs sites. None of this is user-facing product functionality.

---

## Observability in Production

**Resolved.** This section originally described a gap in an AWS-hosted deployment; production now runs on the production homelab server, not AWS (see [Install With Docker](/homelab/installation/docker)). Loki, Tempo, Grafana and Prometheus run there, and the production backend is configured with `LOGGING_ENABLED`, `TRACING_ENABLED` and `METRICS_ENABLED` all set to `true`, pointing at that Loki and Tempo. The shipped homelab compose file is more conservative: it turns logging on and leaves tracing and metrics off, so a self-hoster gets console and optional Loki logging only.

What production receives today is structured logs (with `requestId` and, for background jobs, `jobId`), the startup `service.version` log from every service, HTTP-level traces, and HTTP plus Node.js process metrics. No service records custom spans or custom metrics yet, and `traceId` is not attached to log lines (see [Observability](/dev/observability)). Grafana dashboards and data sources are kept in the repo-root `observability/` directory.

**Why this matters independent of the product roadmap:** none of the knowledge-engine capabilities (search quality, the MCP server, the conversational assistant) can be responsibly operated without knowing whether the system is actually healthy - a search-quality regression or an MCP server outage should be caught by observability tooling, not by a user complaining first.

## Website and Docs Traffic Analytics (Matomo)

**Resolved for the website, not for the docs.** A Matomo instance runs on the production homelab server. The marketing website loads the Matomo tracking snippet from its shared layout (`website/src/layouts/Layout.astro`), so website traffic is tracked. The docs site has no Matomo snippet, so docs traffic is not tracked.

## Open Questions, Not Yet Decided

- Whether to add Matomo tracking to the docs site.
- How much observability the V3 business tier launch needs beyond what runs today (operating a multi-tenant SaaS without alerting and per-tenant visibility seems clearly wrong).

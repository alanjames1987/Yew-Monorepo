# Roadmap

Yew Search is a **knowledge engine**: "one place for your knowledge" for individuals, and "one place for your company's knowledge" for teams. Search is the foundation. Summaries, an agent, and a read-only MCP server that other AI tools can connect to are what make it a knowledge engine rather than a search box.

It follows the fair-code, open-core model of GitLab, Mattermost and n8n: a self-hosted version that's free for personal use, a hosted business tier, and an enterprise tier.

For the reasoning behind the permission model and the MCP design, see the [Detailed Roadmap](./detailed-roadmap.md). For supporting software such as observability and analytics, see the [Operations Roadmap](./operations-roadmap.md).

## Overview

| Version | Focus | Status |
|---|---|---|
| V1 | Self-hosted homelab MVP | Done |
| V2 | Knowledge engine: summaries, agent, MCP | Core shipped |
| V3 | Teams, permissions and the hosted business tier | In progress |
| V4 | Enterprise tier | Planned |
| V5 | Turnkey enterprise identity and infrastructure-as-code | Planned |

## V1: Self-Hosted Homelab MVP

**Status:** done.

**For:** individuals, families and homelab users.

- One Docker Compose install with five containers: Postgres, OpenSearch, Hatchet, the backend and the web app
- Cookie-based sessions (never JWTs), Argon2 passwords, a first-user setup page, and a Users page for adding accounts
- A plugin integration system, with background syncs run by Hatchet
- Integrations: Gmail, Google Calendar, FTP/FTPS, a web crawler (an add-on with a headless browser and a Tor proxy), and Jellyfin subtitles
- Hybrid search: OpenSearch keyword search (BM25), optional vector search with embedding configs, and score fusion, tuned against a real evaluation set
- Database migrations for Postgres and OpenSearch, run automatically when the backend starts

## V2: Knowledge Engine

**Status:** core shipped, and running in production on the homelab.

**For:** the same self-hosted users, and the foundation for every tier after it.

- **Rerank configs:** an optional reranker model that refines the final ranked list
- **Summary configs:** a chat model writes an answer from the top results, streamed to the page
- **Citation configs:** a model scores each source against the summary, and the sources that support it are listed with their scores
- **MCP server:** read-only knowledge retrieval for AI tools, authenticated with API keys or OAuth
- **The agent:** an add-on service that answers harder questions by running its own searches through the MCP server and citing what it finds
- **API keys, search history, and user settings** with search default configs
- **Model choice at every stage:** self-hosted models on Ollama or similar servers, or hosted providers

Still to do in V2:

- Multi-turn follow-up questions with the agent
- Collections: grouping integrations to search together
- More integrations: Google Drive, Dropbox, Microsoft Outlook and Microsoft Teams have shipped; OneDrive and SharePoint are next

## V3: Teams, Permissions and the Business Tier

**Status:** in progress. Organizations, teams and permissions have shipped and are running in production on the homelab.

**For:** teams and small companies, self-hosted or hosted.

Shipped:

- Organizations and teams, with membership, an owner, and invitations
- Permissions per person in each organization: a baseline every member has, more turned on by an admin, and everything for the owner (see [Permissions](/homelab/admin/permissions) and [Permission Recipes](/dev/backend/permission-recipes))
- Sharing integrations with teams: everyone on a team can read and search what's shared with it
- One normalized auth principal: sessions, API keys and OAuth tokens all load the same caller and go through the same checks

Still to do:

- API keys and OAuth tokens with their own, narrower permissions. Today each acts as its owning user, with exactly that user's permissions
- Sharing collections with teams, once collections exist
- The hosted business tier: multi-tenant hosting on Kubernetes with a Helm chart, billing and plans, onboarding, and an admin dashboard

## V4: Enterprise Tier

**Status:** planned.

**For:** large companies with compliance requirements.

- Dedicated infrastructure per customer
- Custom and private integrations
- Audit logs, data retention policies and full data export
- SOC 2 Type II, GDPR work, and HIPAA if needed
- Dedicated support and professional services

## V5: Turnkey Enterprise Identity

**Status:** planned.

**For:** the same enterprise customers, once V3's permission model has been stable in real use.

- SSO with SAML 2.0 and OIDC
- SCIM provisioning, mapping identity-provider groups to Yew Search teams
- A Terraform provider for Yew Search's own resources, such as organizations, teams and permission grants
- To consider at this point: syncing a source system's own access-control lists into Yew Search, instead of using only Yew Search's permission model

## Tiers

| Tier | Who it's for | What's included |
|---|---|---|
| Self-hosted | Individuals, families, homelabs | Free. Search, every integration, and the V2 knowledge engine features today. Community support. |
| Business | Companies that want it hosted | Paid. Hosted for you, organizations, teams and permissions, SSO with Google and Microsoft, email support, an uptime SLA. |
| Enterprise | Large companies | Custom pricing. Dedicated infrastructure, custom integrations, compliance, SAML and SCIM, dedicated support. |

Which of the V2 knowledge engine features stay in the free self-hosted tier long term is still an open question. They're all available self-hosted today.

## Notes

- Self-hosted deployments stay supported across every version.
- Breaking changes are announced 90 days ahead.
- Work happens out of order when there's a direct reason. V2's knowledge engine shipped before the permission work because a single-user or family homelab doesn't need teams, and hybrid search moved into V1 because a knowledge engine with poor search results isn't useful to anyone.

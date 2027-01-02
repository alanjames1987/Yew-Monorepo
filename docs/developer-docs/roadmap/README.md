# Roadmap

Canknowpy is self-hosted search for your scattered knowledge, built as a **knowledge engine**. Search is the foundation. Summaries, an agent, and a read-only MCP server that other AI tools can connect to are what make it a knowledge engine rather than a search box.

Like GitLab, Mattermost and n8n, it comes as a free self-hosted version, a hosted business tier and an enterprise tier. Like n8n and Elastic, its license stops anyone from reselling it as a hosted service: see the [License FAQ](/homelab/license/faq).

For the reasoning behind the permission model and the MCP design, see the [Detailed Roadmap](./detailed-roadmap.md). For supporting software such as observability and analytics, see the [Operations Roadmap](./operations-roadmap.md).

## Overview

| Version | Focus | Status |
|---|---|---|
| V1 | Self-hosted homelab MVP | Done |
| V2 | Knowledge engine: summaries, agent, MCP | Core shipped |
| V3 | Teams, permissions and the hosted service | In progress |
| V4 | Enterprise tier | Planned |
| V5 | Turnkey enterprise identity and infrastructure-as-code | Planned |

## V1: Self-Hosted Homelab MVP

**Status:** done.

**For:** individuals, families and homelab users.

- One Docker Compose install with five containers: Postgres, OpenSearch, Hatchet, the backend and the web app
- Cookie-based sessions (never JWTs), Argon2 passwords, a first-user setup page, and a Users page for adding accounts (both since replaced by sign-up and invitations, in V3)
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
- **More integrations:** Google Drive, Dropbox, Microsoft Outlook, Outlook Calendar, Microsoft Teams, Slack, Mattermost, Nextcloud Talk, Notes and Calendar, Notion, Trello, Jira, Confluence, Asana, Zendesk, GitHub, GitLab, Gitea and Forgejo issues, Paperless-ngx, IMAP email, CalDAV calendars, RSS, Amazon S3 and SMB network shares

Still to do in V2:

- Chat with your data: multi-turn follow-up questions. Parked for now, because Canknowpy is search first and every AI feature stays optional
- Collections: grouping integrations to search together
- More integrations, built as pilot users need them

## V3: Teams, Permissions and the Hosted Service

**Status:** in progress. Organizations, teams, permissions, sign-up and invitations have shipped and are running in production on the homelab. The hosted service is running but hasn't launched.

**For:** teams and small companies, self-hosted or hosted.

Shipped:

- Organizations and teams, with membership, an owner, and invitations
- Permissions per person in each organization: a baseline every member has, more turned on by an admin, and everything for the owner (see [Permissions](/homelab/admin/permissions) and [Permission Recipes](/dev/backend/permission-recipes))
- Sharing integrations with teams: everyone on a team can read and search what's shared with it
- One normalized auth principal: sessions, API keys and OAuth tokens all load the same caller and go through the same checks
- One organization per request: every request runs in one organization, and all data belongs to exactly one
- Sign-up: an account plus an organization it owns, in one step. Open on first run, and after that only when `ALLOW_SIGNUP` is on
- Invitations as the one way to join someone else's organization: single-use links that last 7 days
- The hosted service at canknowpy.com: one AWS server running everything with Docker Compose, plus a managed Postgres database, from the same code as the self-hosted install

Still to do:

- API keys and OAuth tokens with their own, narrower permissions. Today each acts as its owning user, with exactly that user's permissions
- Sharing collections with teams, once collections exist
- Before the hosted service launches: email verification and password reset, limits per organization, account deletion, and encryption of stored credentials
- After launch: billing and plans, onboarding, and an admin dashboard

## V4: Enterprise Tier

**Status:** planned.

**For:** large companies with compliance requirements.

- Dedicated infrastructure per customer, on Kubernetes with a Helm chart
- Custom and private integrations
- Audit logs, data retention policies and full data export
- SOC 2 Type II, GDPR work, and HIPAA if needed
- Dedicated support and professional services

## V5: Turnkey Enterprise Identity

**Status:** planned.

**For:** the same enterprise customers, once V3's permission model has been stable in real use.

- SSO with SAML 2.0 and OIDC
- SCIM provisioning, mapping identity-provider groups to Canknowpy teams
- A Terraform provider for Canknowpy's own resources, such as organizations, teams and permission grants
- To consider at this point: syncing a source system's own access-control lists into Canknowpy, instead of using only Canknowpy's permission model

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

# AI Workflow Docs

This directory holds provider-agnostic guidance for AI coding agents working
on Yew Search.

## Goals

- Keep one shared policy model across agents
- Keep workflow specs explicit and easy to reuse
- Reduce provider lock-in for day-to-day development tasks

## Structure

- `policies/`: shared engineering and collaboration rules (`core.md`)
- `workflows/`: task-oriented execution specs (see `workflows/README.md`)
- `skills/`: reusable skills, the canonical source for every provider
- `extensions/`: TypeScript tool extensions for the pi coding agent that give
  it read access to GitHub Actions, GitLab pipelines, Loki logs and Trello

## Skills

| Skill                | Use it to                                                         |
| -------------------- | ----------------------------------------------------------------- |
| `bootstrap-context`  | Get oriented at the start of a conversation                       |
| `bootstrap-tooling`  | Check the CLI tools needed for infra and CI work                  |
| `local-stack`        | Bring up the stack locally and confirm it's healthy               |
| `tail-logs`          | Watch the backend's output while iterating                        |
| `backend-admin-cli`  | Create users and test integrations, or reset the local database   |
| `client-cli`         | Drive a running backend over its HTTP API                         |
| `integrations`       | Create or change an integration under `backend/src/integration`   |
| `trello`             | Read and manage cards on the Yew Search Trello board              |
| `yewsearch-mcp`      | Query indexed content through the deployed MCP endpoint           |

## Provider Mapping

- Canonical instructions: `AGENTS.md`
- Claude wrapper: `CLAUDE.md` (symlink to `AGENTS.md`)
- Gemini wrapper: `GEMINI.md`

## Current Scope

- Agents work from local repo context; there are no MCP servers set up for
  development tooling. (This is about the agents' own tooling. The product
  itself ships an MCP server, in `backend/src/mcp`.)
- Local repo workflows only

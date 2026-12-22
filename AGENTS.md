# Yew Search agent instructions

This file is the canonical instruction source for AI agents in this repo.

## Scope

These instructions apply repository-wide unless a deeper scoped instruction
file overrides them.

## Source of truth

- **Start here, once per conversation, before anything else:**
  `ai/skills/bootstrap-context/SKILL.md`
- Core policy: `ai/policies/core.md`
- Workflow specs: `ai/workflows/`
- Integration creation workflow: `ai/workflows/create-integration.md`
- Agentic local-dev loop: `ai/workflows/agentic-loop.md`
- Skills (canonical): `ai/skills/`
- Shared integration skill: `ai/skills/integrations/SKILL.md`
- Trello board access: `ai/skills/trello/SKILL.md`

If provider-specific files exist (`CLAUDE.md`, `GEMINI.md`), treat them as thin
wrappers. Shared behavior belongs here and in `ai/`.

## Current operating model

- Keep the system simple
- Do not introduce MCP servers for agent tooling yet (this is about how agents
  work in this repo; the product's own MCP endpoint in `backend/src/mcp/`
  exists and is fair game)
- Prefer local repo context over external systems
- Focus on reproducible, documented workflows

## Required working style

- Follow existing project architecture and conventions
- Keep changes scoped to the user request
- Do not add speculative infrastructure
- Document any new workflow in `ai/workflows/`
- When adding a new integration, use `ai/skills/integrations/SKILL.md` and the
  integration docs in `docs/developer-docs/integration/`
- Keep provider-specific skill locations as wrappers to `ai/skills/`, not as a
  second source of truth

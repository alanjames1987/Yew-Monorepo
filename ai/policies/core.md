# Core policy

## Purpose

Define shared behavior for AI agents working in this repository.

## Principles

- Prefer simple, explicit solutions
- Follow existing architecture and naming patterns
- Avoid introducing new infrastructure unless requested
- Keep changes small and reversible

## Execution rules

- Use local repo context first
- Align with existing docs under `docs/developer-docs/`
- Preserve compatibility with current integration loader and polling model
- Do not create parallel patterns when a project standard exists

## Documentation rules

- New workflow guidance goes in `ai/workflows/`
- Keep provider-specific wrappers thin (`CLAUDE.md`, `GEMINI.md`)
- Keep shared instructions in `AGENTS.md` and `ai/`

## Out of scope for now

- MCP server setup for agent tooling (the product's own MCP endpoint in
  `backend/src/mcp/` is normal product code)
- External system integrations for workflow orchestration

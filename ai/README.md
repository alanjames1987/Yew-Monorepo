# AI workflow docs

This directory contains provider-agnostic AI guidance for Yew Search.

## Goals

- Keep one shared policy model across agents
- Keep workflow specs explicit and easy to reuse
- Reduce provider lock-in for day-to-day development tasks

## Structure

- `policies/`: shared engineering and collaboration rules
- `workflows/`: task-oriented execution specs
- `skills/`: provider-agnostic reusable skills (canonical source)

## Provider mapping

- Canonical instructions: `AGENTS.md`
- Claude wrapper: `CLAUDE.md` (symlink to `AGENTS.md`)
- Gemini wrapper: `GEMINI.md`

## Current scope

- No MCP server yet
- Local repo workflows only
- One supported skill today: integration creation (`ai/skills/integrations/`)

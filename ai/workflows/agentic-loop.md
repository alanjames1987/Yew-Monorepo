# Workflow: Agentic loop

## Trigger

Use this workflow when given a task to execute autonomously against a
locally running Yew Search instance - implement, run, observe, iterate
until done, then hand back for review. See `plans/agentic.md` for the
full background and rationale.

## Required context

- `ai/skills/local-stack/SKILL.md` - bringing the stack up and confirming
  it's healthy
- `ai/skills/tail-logs/SKILL.md` - watching backend output while iterating
- `ai/skills/client-cli/SKILL.md` - driving the API to create integrations
  and inspect synced content
- `ai/skills/backend-admin-cli/SKILL.md` - user bootstrapping and db-reset
- `docs/developer-docs/integration/writing-integrations.md` - `authType` field
  convention if the task touches an integration
- Standing precedence for all code changes: `ai/policies/core.md` →
  `ai/workflows/` → `ai/skills/` → `docs/developer-docs/` → `CLAUDE.md`

## Constraints

- Offline mode only: integrations are limited to `crawler`, `ftp`, and
  `hello-world` (`authType: "credentials"`). Do not build against or
  re-enable OAuth-based integrations under this workflow.
- Use `client-cli` to inspect data - never query Postgres directly.
- Report status in the session: a short update per meaningful change,
  not just at final completion.
- Don't report something as done or working before verifying it (see
  Validation checklist).
- Follow the docs/docs standards for whatever layer the task touches
  (`docs/developer-docs/backend/*` for NestJS conventions, `docs/developer-docs/frontend/*` for
  Svelte, etc.) in addition to the `ai/` policy/skill precedence above.

## Steps

1. Bring up the stack (`local-stack` skill) - native flow for active
   iteration, or the fully containerized flow if the task specifically
   requires verifying the whole offline app.
2. Confirm the stack is actually healthy (`healthcheck`/`databasecheck` via
   `client-cli`) before starting work - don't assume a prior session left
   it running correctly.
3. Implement the task, following existing architecture and the docs/docs
   standards for the layer being touched.
4. While iterating, tail backend output (`tail-logs` skill) to observe real
   behavior - task scheduling, errors, polling cycles - not just static
   code review.
5. Use `client-cli` to exercise the change end-to-end: create/link a
   crawler or ftp integration if relevant, run a search, inspect synced
   content.
6. If blocked (missing information, a decision only Alan can make, a
   destructive/risky action), stop and ask rather than guessing or
   proceeding unsupervised.
7. After each meaningful change - and again once the task is verified
   done - report it: a short narrative first covering logs seen and any
   problem hit and how it was resolved, then a bulleted what/before/now/why
   per change, server status, and next steps.
8. Leave the stack running (or note in the update that it's been
   stopped) so Alan can review and test immediately - the whole point of
   running locally is that the code is already there to try.

## Deliverables

- Working code changes matching the task, following repo conventions.
- Evidence of verification (log excerpts, `client-cli` output, or
  equivalent) - not just "should work."
- A status update per meaningful change, plus one marking final
  completion or a blocker.

## Validation checklist

- Stack was confirmed healthy before and after the change
  (`healthcheck`/`databasecheck`), not just assumed running.
- The change was exercised through the actual running stack - task
  scheduling observed in logs, or content/search results confirmed via
  `client-cli` - not verified by reading code alone.
- A status update was given for each meaningful change and for the final
  outcome, each following the story-then-summary format - not batched
  into a single end-of-task message, and not so granular that every
  single file edit gets its own update.

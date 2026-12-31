# Workflows

Workflow specs define repeatable execution patterns for common tasks.

## Active Workflows

- `agentic-loop.md`: work a task autonomously against a locally running Canknowpy
  Search instance (implement, run, observe, iterate), then hand back for
  review
- `create-integration.md`: standard process for adding a new Canknowpy integration
- `experimental-builds.md`: build a branch as `-experimental` images and run
  it on dev with a copy of production data
- `install-local-skills.md`: install or link `ai/skills/*` into local AI
  runtimes

## Workflow Contract

Each workflow should define:

- Trigger
- Required context
- Constraints
- Execution steps
- Deliverables
- Validation checklist

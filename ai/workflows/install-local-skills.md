# Workflow: Install local skills

## Trigger

Use this workflow when local AI runtimes need to discover skills defined in
`ai/skills/`.

## Source of truth

- Canonical skill source: `ai/skills/`
- Codex runtime skill path: `~/.codex/skills/`
- Optional provider wrapper path: `.claude/skills/`

## Constraints

- Do not duplicate authored skill content outside `ai/skills/`
- Keep provider-specific paths as wrappers/symlinks
- Keep `.system` skills under `~/.codex/skills/.system` unchanged

## Steps

1. Ensure each skill has valid metadata frontmatter (`name`, `description`)
2. For each `ai/skills/<skill-name>` directory, create or refresh a symlink at
   `~/.codex/skills/<skill-name>` to the canonical directory
3. If `.claude/skills` wrappers are needed, point them to `ai/skills/*`
4. Restart Codex so the runtime refreshes the skill index
5. Validate trigger behavior with one prompt per skill

## Validation checklist

- Skill appears in Codex available skills list
- Triggering prompt selects the expected skill
- Edits in `ai/skills/*` are reflected through wrappers/symlinks

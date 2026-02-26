# Skills

This directory is the canonical, provider-agnostic source for AI skills in this
repository.

## Rules

- Author and update skills only under `ai/skills/`
- Each skill must include `SKILL.md` with YAML frontmatter (`name`,
  `description`)
- Provider-specific skill locations (for example `.claude/skills/`) should only
  contain wrappers/symlinks to this directory

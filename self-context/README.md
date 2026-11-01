# self-context

Gitignored scratch space, at repo root, for cross-session continuity notes
dumped as `*.md` files - a repo-local complement to the
`~/.claude/projects/.../memory/` system, not a replacement for it.
Everything in this directory except this README is ignored (see
`.gitignore`), so nothing dumped here ever gets committed.

`ai/skills/bootstrap-context/SKILL.md` reads every `*.md` here as part of
its grounding pass, alongside `MEMORY.md` and the rest of its
reconstruction roadmap.

## What belongs here

Informal, short-lived continuity notes that don't warrant a structured
memory entry - a half-finished thought, a "pick up here next time" pointer,
a raw dump of something worth not re-deriving but not yet worth writing up
properly. One topic per file, named for what it's about (e.g.
`search-relevance-tuning.md`), not one giant running log.

If something here turns out to be durable and well-formed, it should
graduate into a real memory file (see the memory system's own guidance on
types: user/feedback/project/reference) rather than live here indefinitely.

## What doesn't

Anything already captured in memory, docs, or `plans/` - don't duplicate.
Nothing solved/closed - clear it out once it's resolved rather than letting
stale notes accumulate.

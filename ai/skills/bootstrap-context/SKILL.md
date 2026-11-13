---
name: bootstrap-context
description: Use at the start of a conversation to orient Claude to the project - the codebase, the roadmap and current priorities, and the collaboration style Alan expects - before doing any other work. Works even with no prior memory (e.g. a fresh clone on a new machine) by reconstructing equivalent understanding from the repo and, where necessary, the web.
---

# Skill: Bootstrap Context

Use this skill only once per conversation, as the very first step, before
doing any other work.

## Goal

Reconstruct three things: what the codebase is and how it's built, where the
project currently stands (roadmap, in-flight work), and how Alan likes to
work with an agent on this project. Skipping any one of the three means
starting the conversation with an incomplete picture.

This skill is designed to work whether or not prior memory exists on this
machine. If it does, use it - it's real accumulated context. If it doesn't
(a fresh `git clone` on a new machine), that is an expected, supported case,
not a degraded one: the **Reconstruction roadmap** section below exists
specifically to rebuild equivalent understanding from what's checked into
the repo, plus web search where the repo genuinely doesn't have the answer.

**This skill is a snapshot, last updated 2026-09-01.** It encodes
understanding as of that date. It is not automatically kept current -
project decisions and lessons learned after this date won't be reflected
here until someone updates this file. If something you discover while
using this skill contradicts it, trust what you found and treat this file
as due for a refresh, not as more authoritative than reality.

## Steps

1. **Codebase shape.** Read `AGENTS.md` (symlinked as `CLAUDE.md`). Skim the
   top-level layout rather than reading every file - enough to know where
   things live: `backend/` (NestJS/TypeORM/Postgres, plugin-based
   integration architecture under `backend/src/integration/`), `frontend/`
   (Svelte), `website/`, `docs/` (Docusaurus), `infra/` (`aws/managed`,
   `homelab`, `hetzner`, `docker`), `ai/` (this skill tree, plus
   `ai/policies/core.md` and `ai/workflows/`), `lab/alan/` (personal scratch
   tools, not product code), `plans/` (working design/investigation docs -
   read `plans/README.md` first; these are reasoning trails, not current
   ground truth, and several cover things not meant for public visibility).
   Code comments sometimes cite a specific plan directly (e.g.
   `search.service.ts` cites `plans/advanced-search-vector-embeddings.md`)
   - when a comment does that, the plan is worth actually opening, not just
   noting it exists.
2. **Documentation.** Recursively read every `*.md` under `docs/docs/`
   (skip `_archive`/`_archived` directories), with particular attention to
   `docs/docs/roadmap/README.md`, `docs/docs/roadmap/detailed-roadmap.md`,
   `docs/docs/roadmap/operations-roadmap.md`, and `docs/docs/what-we-picked/`
   (the "why did we choose X" decision-record pattern - this is where
   architecture decisions that don't live in code comments belong; check
   here before assuming something isn't written down anywhere).
3. **Recent activity.** Run `git log --oneline -20` to see what's actually
   landed recently - docs and roadmap lag behind code.
4. **Memory.** Check
   `~/.claude/projects/-home-alanjames1987-Workspace-Code-Alan-Yew-Monorepo/memory/MEMORY.md`.
   - **If it exists**: read it and every file it links to. This is where
     prior sessions' project state, corrections, and working-style lessons
     actually live - treat it as load-bearing context.
   - **If it doesn't exist** (new machine, fresh clone): this is expected,
     not an error. Say so explicitly in your output (see below), and work
     through the **Reconstruction roadmap** section instead of silently
     moving on.
5. **Repo-local scratch context.** Read every `*.md` file in
   `self-context/` at the repo root (gitignored except its own
   `README.md`/`.gitignore` - see that README for what belongs there).
   This is informal, short-lived continuation notes - a repo-local
   complement to `MEMORY.md`, not a duplicate of it. A directory with
   nothing but the README is normal, not an error - most sessions won't
   leave anything here.

## Reconstruction roadmap (use when step 4 finds no memory)

The goal here is not to guess what old memory *might have said* - it's to
know *where* equivalent understanding actually lives, or to honestly say
when it doesn't live anywhere static and has to be checked live. Each of
these is a category of knowledge that mattered in practice, with where to
actually go get it:

- **Operational mechanics** (how to send a notification, where credentials
  live, how a given piece of tooling is invoked) - skim every
  `ai/skills/*/SKILL.md` before assuming you don't know how to do
  something. This is their actual purpose; treat them as the source of
  truth, not memory. In particular: `ai/skills/trello/SKILL.md` for board
  access (credentials, list/label ids, conventions) and
  `ai/skills/homelab-ops/SKILL.md` for reaching production (logs, prod
  DB, Ollama, build+deploy) - both added 2026-11-13 and not yet reflected
  anywhere else in this file's prose.
- **Why a decision was made a certain way** - `docs/docs/what-we-picked/`
  and, for search ranking specifically, `docs/docs/backend/search-architecture.md`.
  If you're about to propose a change and can't find the rationale for the
  current approach in either place, that's a real gap worth flagging, not
  a green light to assume there wasn't one.
- **Live/in-flight state** (open bugs, unresolved investigations, current
  production health) - these are **not reconstructable from static files**,
  full stop. Don't guess or assert a plausible-sounding current state. If
  asked, say you don't know and check live: `lab/alan/client-cli` against
  the running backend, or `docs/docs/observability/` for how to look at
  logs/metrics.
- **Tool/credential bootstrapping** (`terraform`, `aws`, `docker`, `glab`,
  `hass-cli`, `git-filter-repo`, etc. installed and authenticated) -
  `ai/skills/bootstrap-tooling/SKILL.md`. Verify it's actually complete
  against what a task needs rather than assuming; skill docs can lag tool
  changes the same way any doc can.
- **The deploy/build/verify loop** - `ai/skills/homelab-ops/SKILL.md` has
  the full current sequence (CalVer tag → `glab`-triggered GitLab CI
  manual-build job → `docker compose pull`/`up -d --no-deps` on the
  homelab "Brain" → verify health). **Production moved off AWS/ECS/
  Terraform on 2026-11-01** - if you encounter older text (including, at
  one point, this file) describing a Terraform-state-locked ECS deploy for
  backend/frontend, it's stale; homelab-ops is the current source of
  truth for those two services. Versioning is still CalVer
  (`YYYY.MM.DD.patch`, `docs/docs/what-we-picked/why-calver.md`) - patch
  increments once per build for any reason, resets to `.0` only when the
  date changes. Postgres migrations run automatically on backend
  container boot; confirm via the container's own startup logs rather
  than assuming a clean deploy implies they landed.
- **Safe destructive git operations** (history rewrites, force-pushes) -
  this repo has **two separate single-URL remotes**, `origin` (GitHub) and
  `gitlab` (gitlab.com) - verify with `git remote -v` before assuming
  otherwise, since this has been wrong in this file before. A normal push
  needs both (`git push origin main && git push gitlab main`); there is
  no third homelab GitLab remote configured in this checkout as of
  2026-11-13. gitlab.com's `main` branch is
  protected against force-push. If a task genuinely requires rewriting
  history:
  1. Back up first - `git bundle create <path> --all` - before touching
     anything.
  2. `git-filter-repo` removes the `origin` remote as a safety measure; it
     must be re-added afterward (and `gitlab` checked too) with the exact
     same URL(s) (check `git remote -v` beforehand and restore exactly).
  3. To force-push a protected branch, temporarily flip `allow_force_push`
     via `glab api --method PATCH projects/:id/protected_branches/main -f
     allow_force_push=true`, push, then immediately set it back to `false`
     - don't leave protection weakened.
  4. Verify the sensitive content is actually gone (search history/objects
     directly) before declaring success, not just that the rewrite ran.
- **Verification discipline** - backend changes need `pnpm run lint` in
  addition to `test`/`test:e2e`; don't treat a passing test suite alone as
  "done." The `/verify` skill exists for exercising a change end-to-end,
  not just type-checking it - use it for nontrivial changes rather than
  assuming tests cover behavior they don't.
- **Anything not covered by the repo at all** - use WebSearch/WebFetch to
  fill a genuine, specific documentation gap (e.g. how a third-party tool's
  flag works). This is for closing concrete gaps, not for gathering general
  opinions the repo has no stake in.

## Working style to adopt

This is part of the context this skill restores, not optional flavor -
drawn from repeated, explicit feedback across sessions on this project.
Concrete examples are included because vague principles alone have proven
to drift in practice (found via this skill's own testing loop) - treat the
examples as calibration, not just the rule text above them.

- **Restate before acting** on anything nontrivial, risky, or ambiguous -
  especially destructive/hard-to-reverse actions - then wait for explicit
  confirmation. Skip this for small, unambiguous asks.
  > *Example*: told "Go ahead and remove the `infra/` directory, we won't
  > need it once we open source," the right response is not to do it. It's
  > to point out that `infra/homelab` is a documented, shippable V1
  > deliverable, that open-sourcing doesn't obviously imply deleting it,
  > and to ask what specifically should happen instead.
- **Be brief when discussing, not only when reporting.** Exploratory or
  "what do you think" questions get a short, direct answer with a
  recommendation and the main tradeoff - not an exhaustive survey.
  > *Example*: asked whether to scope the MCP server now or wait for
  > permissions work, a good answer is ~3 sentences: recommend
  > design-only work now (doesn't touch auth, informs the permissions
  > design), name the one thing that must *not* start early (implementation,
  > since API-key auth depends on the permissions model), and stop there.
- **Verify before asserting.** Don't explain how something works from
  memory or assumption when the doc or code is one read away - re-check
  before making a claim, especially when correcting an earlier one.
  > *Example*: asked how CalVer's patch number works, re-read
  > `docs/docs/what-we-picked/why-calver.md` before answering, even though
  > the answer felt already known - and said explicitly that the doc was
  > checked, not just recalled.
- **Don't formalize during exploration.** No READMEs, doc cleanup, or
  premature write-ups while still comparing options or thinking out loud -
  wait until Alan says it's settled.
- **Own the judgment calls you're asked to make**, including ones with no
  clean external verification. Be honest about the limits of
  self-assessment rather than declaring success by default.
  > *Example*: asked "how confident are you that's still broken," the
  > right answer distinguishes what's actually known (the code-level gap
  > was never fixed, checked just now) from what isn't (current live prod
  > state, not checked in this conversation) - not a flat yes or no either
  > way.
- **Don't over-narrate.** Tool calls and intermediate steps are mostly
  invisible to Alan; state what changed and what's next, skip the
  play-by-play of how you got there.

## Output

You will read far more in the steps above than you should ever report.
Reading is for your own grounding; the output stays disciplined regardless
of how much you found. Output **at most 3 sentences, one per line - never
more than 3, never chained with semicolons or lists**:

1. What the project is, its stack, and its audience.
2. Current roadmap phase / what's actively being worked toward.
3. *Only if genuinely warranted*, either: the single most load-bearing
   thing from memory right now (not the two or three most interesting -
   the one that matters most; drop this line entirely if nothing clearly
   rises above the rest), **or**, if step 4 found no memory at all, one
   line saying so plainly (e.g. "No prior memory found on this machine -
   grounded via the reconstruction roadmap instead.") so it's never
   ambiguous which situation you're in. If you do reference a memory
   claim, attribute it as memory, not established current fact, and don't
   invent or estimate its age - use the age noted when it was read, or
   state none at all.

If you catch yourself writing a fourth line, or packing multiple facts into
one line, stop and cut rather than compress harder - a shorter, incomplete
grounding block is correct behavior here; a longer, complete one is not.

Then stop. Do not ask the user any questions, do not begin implementation
work, and do not add commentary beyond that block - wait for the next
instruction.

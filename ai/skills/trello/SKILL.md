---
name: trello
description: Use when reading, creating, labeling, or moving cards on the Yew Search Trello board - ticket work, triage, or board organization.
---

# Skill: Trello

## Credentials

Root `.env-services` (gitignored) has `TRELLO_API_KEY`, `TRELLO_API_SECRET`,
`TRELLO_USER_TOKEN`. Source it before calling the API:

```bash
set -a; source .env-services; set +a
curl -s "https://api.trello.com/1/cards/<shortLink>?key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN&fields=name,desc,idList&labels=true"
```

Cards are addressed by their `shortLink` (the short code in the card's URL,
e.g. `qEtK0YAJ`), not their full id, for every read. Trello's API accepts
`shortLink` directly in place of `id` on `GET`/`PUT`/`POST .../idLabels`
calls - no separate lookup needed.

## Board, lists, labels

Board id: `69018b54c84a36b47fd8ead2`

| List | id |
|---|---|
| Backlog | `69018b86ccc124462dfba5c0` |
| AI Generated | `6a7306fae51daa360bed0469` |
| Do Next | `6aeb410ccaeae0826b2d9067` |
| In Progress | `69018b8c5606f2e229bca177` |
| In Review | `69018b91702f89419eb78505` |
| Done | `69018b920d99a357635dcee1` |

| Label | id |
|---|---|
| AI Generated | `6ac9034fa01d8b877a43d334` |
| Bug | `6ac9038e35d0512472df0e7c` |
| Backend | `69018c2be65b21e2ce0a78f1` |
| Frontend | `69018c321bd2fc1e6d068b26` |
| Chore | `6af6b9bf984b8dd672673190` |
| Feature | `69018b54c84a36b47fd8eb22` |
| Epic | `69018b54c84a36b47fd8eb27` |
| Research | `69018b54c84a36b47fd8eb26` |
| Manual (No AI) | `69018b54c84a36b47fd8eb23` |
| Won't Do | `69018b54c84a36b47fd8eb25` |

There is also one unnamed/orange label (`69018b54c84a36b47fd8eb24`) - never
apply it, it carries no meaning. Only use the 10 named labels above. If the
board ever needs a label that doesn't exist yet, create it first
(`POST /1/boards/<id>/labels?name=...&color=...`) rather than reusing the
unnamed one or inventing an id.

Re-fetch `GET /1/boards/<id>/labels` before relying on this table for
anything beyond a quick lookup - it's a snapshot, and new labels do get
added (e.g. `Chore` didn't exist until 2026-11-13).

## Conventions

- **Title prefix implies its label.** A card titled `Feature: ...` should
  carry the `Feature` label; `Chore: ...` → `Chore`; `Bug: ...` → `Bug`.
  This is enforced inconsistently by hand, not automatically - when doing
  any board-wide labeling pass, check for `<Prefix>:`-titled cards missing
  their matching label as a cheap, high-confidence first pass before doing
  deeper per-card judgment calls.
- **Don't label from the title alone for anything beyond that exact
  prefix match.** Deciding `Frontend`/`Backend`/`Research`/`Epic`/etc.
  needs real evidence - cross-reference `git log --all --grep=<shortLink>`
  in the Yew-Monorepo repo and read the actual commit diffs, not just the
  card text. Many commit messages cite the card's `shortLink` directly.
- **"AI Generated" is both a list and a label** - they're independent.
  The list is where agent-created cards get filed; the label is a
  judgment call about whether a card's content/description reads as
  agent-authored (tone, structure) regardless of which list it's
  currently sitting in.
- **Moving a card to Done is a factual claim**, not a tidying action -
  only do it after confirming the described work is actually merged to
  `main` and shipped, not just that related code exists. When unsure,
  leave it where it is and say so rather than guessing.
- Use `pos=top` when moving a card into Done (`PUT
  /1/cards/<id>?idList=<doneListId>&pos=top&...`) so newly-closed work is
  visible at a glance rather than buried at the list's bottom.
- Adding a label is additive by default - don't remove existing labels
  you're not confident about just because a new pass disagrees with them.

## Common operations

```bash
# Read a card
curl -s "https://api.trello.com/1/cards/<shortLink>?key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN&fields=name,desc,idList&labels=true"

# Add a comment
curl -s -X POST "https://api.trello.com/1/cards/<shortLink>/actions/comments?key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN" \
  --data-urlencode "text=..."

# Apply a label
curl -s -X POST "https://api.trello.com/1/cards/<shortLink>/idLabels?value=<labelId>&key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN"

# Move to top of a list
curl -s -X PUT "https://api.trello.com/1/cards/<shortLink>?idList=<listId>&pos=top&key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN"

# Create a card
curl -s -X POST "https://api.trello.com/1/cards?key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN" \
  --data-urlencode "idList=<listId>" \
  --data-urlencode "name=..." \
  --data-urlencode "desc=..."

# List every card on the board (one call, use for board-wide passes)
curl -s "https://api.trello.com/1/boards/69018b54c84a36b47fd8ead2/cards?fields=id,name,desc,idList,shortLink,labels&key=$TRELLO_API_KEY&token=$TRELLO_USER_TOKEN"
```

## Board-wide passes

For anything touching many cards at once (relabeling, triage, bulk moves),
prefer `Agent`/`Workflow` with forks or parallel subagents over doing it
serially yourself - but keep the fan-out modest. A board of ~240 cards
needs on the order of 10-20 forks doing chunked git-history investigation,
not more; each fork should apply its own findings to Trello directly as it
finishes rather than batching everything up to report back at the end, so
partial progress is never silently lost if something gets interrupted.

---
name: bootstrap-context
description: Use at the start of a conversation to orient Claude to the project by reading all docs/docs markdown files and producing a one-line summary of what the project is.
---

# Skill: Bootstrap Context

Use this skill only once per conversation, as the very first step, to establish
what this project is before doing any other work.

## Goal

Read the documentation in `docs/docs` and emit a single sentence that captures
the project's purpose, tech stack, and primary audience — enough context for
Claude to apply the right judgment throughout the rest of the session.

## Steps

1. Recursively read every `*.md` file under `docs/docs/`. Skip `_archive` and
   `_archived` directories.
2. Synthesize what the project does, how it is built, and who uses it.
3. Output **exactly one line** in the form:

   > {Project name} is a {what it does} built with {primary tech}, targeting
   > {audience/use-case}.

   Do not add bullet points, headers, or any additional text.

## Constraints

- Output is a single sentence only — no preamble, no explanation.
- Do not ask the user any questions.
- Do not begin implementation work; this skill is context-only.
- After outputting the summary, stop and wait for the next user instruction.

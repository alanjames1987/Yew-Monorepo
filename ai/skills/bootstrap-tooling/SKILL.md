---
name: bootstrap-tooling
description: Use at the start of a session that will touch infra/CI (Terraform, AWS, GitLab pipelines, Docker) to check that the required CLI tools are installed and authenticated, installing anything missing via Homebrew.
---

# Skill: Bootstrap Tooling

Use this skill once per session, before doing any infra/CI work, to confirm
the CLI tools this repo's workflows depend on are present and authenticated.
Context-only, like `bootstrap-context` - it does not do implementation work.

## Goal

Check for `terraform`, `aws` (awscli), `docker`, and `glab`, install any that
are missing via Homebrew, check each one's auth/session state, and report a
compact status table. Stop and name the exact command needed for anything
that requires the user's own interactive login.

## Steps

1. Check `brew` is on `PATH` (`which brew`). If missing, report that Homebrew
   itself needs to be installed by the user (its installer is interactive/
   needs sudo) and stop - nothing else in this skill can proceed without it.
2. For each of `terraform`, `aws`, `docker`, `glab`: run `which <tool>`. If
   missing, run `brew install <formula>` (formula names match the binary
   names for all four).
3. Check auth/session state, without fabricating or prompting for
   credentials:
   - `aws sts get-caller-identity` - report the resolved account ID and ARN.
     If the ARN contains `:root`, flag this explicitly: an agent operating
     as the AWS root user is a standing risk, not something this skill can
     fix, but it's worth surfacing every session.
   - `glab auth status` - report which host it's authenticated to and as
     whom.
   - `docker info` (or `docker ps`) - confirm the daemon is reachable.
4. For anything not authenticated, name the exact command the user needs to
   run themselves (`aws configure` / `aws sso login`, `glab auth login`,
   starting the Docker daemon) - do not attempt these interactively.
5. Output a compact status table (tool, installed?, authenticated?, notes)
   and stop.

## Constraints

- Read-only with respect to credentials: never generate, guess, or store
  tokens/secrets. Only install software and report status.
- Don't install anything not in the four-tool list above without a reason
  tied to an actual workflow in this repo - see "Deliberately excluded"
  below.
- After outputting the status table, stop and wait for the next user
  instruction; this skill does not chain into other work automatically.

## Deliberately excluded

`gh` (GitHub CLI) and `kubectl` are not installed by this skill. GitHub is
only a push-mirror remote for this repo (`origin`'s fetch remote, not where
CI/CD runs - see `.gitlab-ci.yml` and `glab`'s role above), and `kubectl`
would only matter for the `infra/aws/k8s` EKS experiment, which is not the
committed deployment strategy (`infra/aws/managed` is - see
`infra/README.md`). Matches the repo's instruction not to add speculative
infrastructure. If either becomes load-bearing for a real workflow, add it
here explicitly rather than by default.

# Workflow: Experimental builds

## Trigger

Use this workflow for work that should run against real data before it is
released to everyone, such as a structural change (for example moving
config ownership to organizations, Trello yZHpHevi). Normal work goes
straight to `main` and the usual CalVer release.

This is a stopgap until staging and experimental environments exist
(Trello WsMSErUn).

## Rules

- Build from a branch, never `main`. Name it `experimental/<topic>`.
- Images are tagged `<yyyy.mm.dd.N>-experimental` and never `latest`, so
  self-hosters and the normal release cycle never pull them. The patch
  number follows the normal CalVer rule (once per build).
- Experimental builds run on the dev instance only, never on production.
- Dev runs on a copy of production data. Only Alan runs the copy.
- Merge to `main` only when Alan says the experiment is done.

## Steps

1. Commit on the `experimental/<topic>` branch and push it to every remote
   (`git remote -v`).
2. Build with the Canknowpy-Infra build script's experimental mode:
   `homelab/build-and-push.sh <service> <yyyy.mm.dd.N> --experimental`.
3. Deploy the `-experimental` tag to the dev instance. Ask Alan where dev
   runs and how to reach it; it isn't written down in this repo.
4. Ask Alan to refresh dev's data with Canknowpy-Infra's
   `homelab/copy-prod-to-dev.sh` if needed. Don't run it yourself.
   It pauses every integration on dev so dev and production don't both
   sync the same accounts, and the backend migrates the copy on its next
   start.
5. Verify on dev the same way as production: check the backend's startup
   logs for migrations, then exercise the change.

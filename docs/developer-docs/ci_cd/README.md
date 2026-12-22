# CI/CD Build and Release Process

Yew Search images are versioned with CalVer (`YYYY.MM.DD.patch`) and pushed to the GitLab container registry. The current build path is the local script `infra/homelab/build-and-push.sh`. GitLab CI build jobs and GitHub Actions build workflows also exist, and GitHub Actions runs the automatic test workflows on every push.

## Overview

| What | Where | Status |
|---|---|---|
| Build and push images | `infra/homelab/build-and-push.sh` | Current build path |
| Build and push images | GitLab CI `manual-build-*` jobs (`.gitlab-ci.yml`) | Exist, not the current path (gitlab.com CI minutes are used up) |
| Deploy website, docs, api-docs to AWS | GitLab CI `manual-deploy-website/docs/api-docs` | Still deploy to AWS |
| Deploy backend/frontend to AWS, run production migration on ECS | GitLab CI `manual-deploy-backend`, `manual-deploy-frontend`, `manual-run-production-migration` | Obsolete, production runs on a homelab server |
| Lint + unit + e2e tests, frontend Playwright tests | GitHub Actions `push->*->*.yaml` | Run automatically on every push |
| Build images to ghcr.io | GitHub Actions `manual->build-*.yaml` | Exist, manual |

### Registries

| Registry | Images | Used for |
|---|---|---|
| GitLab, `registry.gitlab.com/alanjames1987/yew-monorepo/<service>` | Every image | Internal: the homelab server's deploys, experiments, backups |
| Docker Hub, `alanjames1987/yewsearch-<service>` | backend, frontend, agent, proxy | Public. The homelab install docs pull from here |
| GitHub, `ghcr.io/alanjames1987/yewsearch-<service>` | backend, frontend, agent, proxy | Public mirror next to the repository |

Releases of the four public images go to all three registries. Docker Hub and GitHub only get `latest` and the version, never experiments. Both show download counts, which GitLab doesn't. The build script reads the logins saved by `docker login` (Docker Hub access token with read & write) and `docker login ghcr.io` (GitHub classic token with `write:packages`). A new GitHub package starts private, so make it public once in its package settings.

Every image build produces three tags:
1. **Commit SHA** - the full commit SHA of the build
2. **`:latest`** - applied to every build
3. **CalVer version** - required (e.g., `:2026.11.05.0`)

## Building Images Locally (Current Path)

`infra/homelab/build-and-push.sh` builds an image on your machine and pushes it to the GitLab registry with the same image names and tags the GitLab CI `manual-build-*` jobs produce. Registry pushes don't use CI minutes.

```bash
infra/homelab/build-and-push.sh <service> <version>
```

- `service`: `backend`, `frontend`, `agent`, `website`, `docs`, `proxy`, or `answers`
- `version`: CalVer `yyyy.mm.dd.N`, validated against `^[0-9]{4}\.[0-9]{2}\.[0-9]{2}\.[0-9]+$`

The script refuses to build unless the working tree is clean and `HEAD` is already on `origin/main`, so every image matches a commit that exists on the remote. It builds for `linux/amd64`, passes `VERSION_TAG` as a build arg, and pushes the SHA, `latest`, and version tags.

`api-docs` is not supported by the script, because its build first generates the OpenAPI spec against a running Postgres. That build exists only as the GitLab CI `manual-build-api-docs` job.

Log in to the registry once before the first push, with a gitlab.com personal access token that has `read_registry` and `write_registry` (or `api`) scope:

```bash
echo $GITLAB_TOKEN | docker login registry.gitlab.com -u your-username --password-stdin
```

### Deploying to the Homelab

Production runs on a homelab server with Docker Compose, not on AWS. After pushing an image, deploy it on the production homelab server by pulling the new image and recreating that service's container:

```bash
docker compose pull <service>
docker compose up -d --no-deps <service>
```

The backend runs its database migrations on start (see [Database Migrations](../migration/README.md)), so a deploy needs no separate migration step.

## GitLab CI

These jobs exist in `.gitlab-ci.yml` but are not the current build path, because the gitlab.com CI minutes are used up. They are all manual and only appear on pipelines started from the web UI or the API.

### Available Jobs

Stages are `Test` (currently has no jobs), `Build` and `Deploy`.

Build stage:
- `manual-build-backend` - NestJS backend API (x86-64 and Arm64)
- `manual-build-frontend` - Svelte frontend (x86-64 and Arm64)
- `manual-build-agent` - agent service, `agent/` (x86-64 and Arm64)
- `manual-build-proxy` - Tor proxy image, `proxy/` (x86-64 and Arm64)
- `publish-backend`, `publish-frontend`, `publish-agent`, `publish-proxy` - join each image's two architectures into one image (see below)
- `manual-build-website` - marketing website
- `manual-build-docs` - documentation site
- `manual-build-api-docs` - generated API reference docs

### x86-64 and Arm64 Images

The backend, frontend, agent and proxy run on people's own machines, including Raspberry Pis, Apple Silicon Macs and Arm cloud hosts, so they're built for both architectures. Each of their `manual-build-*` jobs runs twice through `parallel: matrix`: `manual-build-backend: [amd64]` on the `saas-linux-small-amd64` runner and `manual-build-backend: [arm64]` on `saas-linux-small-arm64`. Both are native builds, with no emulation, and Arm64 small runners cost the same compute minutes as x86-64 ones. Each pushes `<commit-sha>-amd64` or `<commit-sha>-arm64`.

When both have finished, `publish-*` starts by itself and joins them with `docker buildx imagetools create` into one image tagged with the commit SHA, the version and `latest`. `docker pull` then picks the right architecture. Play both architectures of a job, or nothing is published. Until then `latest` and the version tag are untouched.

Docker-in-Docker on the Arm runners needs `--mtu=1400` ([gitlab-org/gitlab#473739](https://gitlab.com/gitlab-org/gitlab/-/issues/473739)), set on the `dind` service of both templates.

The website, docs and API docs only run on our own servers, so they stay x86-64 only.

The GitHub workflow `push->*->arm64-images.yaml` builds the same four images on GitHub's Arm runners and smoke-tests them whenever a Dockerfile or lockfile changes. It publishes nothing, but catches an Arm-only break before a release.

Deploy stage:
- `manual-deploy-website`, `manual-deploy-docs`, `manual-deploy-api-docs` - deploy to AWS ECS through Terraform (`infra/aws/managed`)
- `manual-deploy-backend`, `manual-deploy-frontend` - **obsolete**. They target the Terraform modules `module.compute_api` and `module.compute_app`, which no longer exist in `infra/aws/managed/main.tf`
- `manual-run-production-migration` - **obsolete**. It runs a migration as a one-off ECS task against the AWS deployment, which production no longer uses

### VERSION_TAG Is Required

Every build and deploy job checks `VERSION_TAG` against `^[0-9]{4}\.[0-9]{2}\.[0-9]{2}\.[0-9]+$` and fails immediately if it is missing, malformed, or left as the default placeholder `yyyy.mm.dd.version`.

### How to Trigger a Build

1. In the GitLab project, go to **CI/CD → Pipelines** and click **Run pipeline**
2. Choose the branch (usually `main`)
3. Under **Variables**, add `VERSION_TAG` with your CalVer version (e.g., `2026.11.05.0`)
4. Click **Run pipeline**, open the pipeline, and click Play (▶) on the job you want in the **Build** stage. For the backend, frontend, agent and proxy, play both the `[amd64]` and `[arm64]` jobs.

All jobs in that pipeline use the same `VERSION_TAG`, so you can start several build jobs from one pipeline to give them the same version.

**Result:**
- `registry.gitlab.com/<namespace>/yew-monorepo/backend:<commit-sha>`
- `registry.gitlab.com/<namespace>/yew-monorepo/backend:latest`
- `registry.gitlab.com/<namespace>/yew-monorepo/backend:2026.11.05.0`

## GitHub Actions

### Automatic Test Workflows

These run on every push to any branch:

- `.github/workflows/push->*->api-lint-e2e.yaml` - lints the backend, runs unit tests, runs the Postgres and OpenSearch migrations, then runs the e2e suite against Postgres and OpenSearch service containers. This is the workflow that shows whether a backend change is safe.
- `.github/workflows/push->*->frontend-tests.yaml` - builds and starts the backend against Postgres and OpenSearch, then runs the frontend Playwright tests.

### Manual Build Workflows

Five manual workflows, named `Manual -> <Name>`:
- **Manual -> Build Backend** - pushes `ghcr.io/<owner>/yew-backend`
- **Manual -> Build Frontend** - pushes `ghcr.io/<owner>/yew-frontend`
- **Manual -> Build Docs** - pushes `ghcr.io/<owner>/yew-docs`
- **Manual -> Build Website** - pushes `ghcr.io/<owner>/yew-website`
- **Manual -> Hello World** - builds the `hello-world` integration test image

The image names have a `yew-` prefix, unlike the GitLab registry names.

Each workflow has one `tag` input (default `latest`) with no CalVer validation. Images are tagged with that value and with the commit SHA.

To run one: open the repository's **Actions** tab, pick the workflow in the left sidebar, click **Run workflow**, choose the branch, set `tag`, and click **Run workflow**.

Log in to ghcr.io to pull these images:

```bash
echo $GITHUB_TOKEN | docker login ghcr.io -u your-username --password-stdin
```

## CalVer Version Format

Yew Search uses **Calendar Versioning (CalVer)** with the format:

```
YYYY.MM.DD.patch
```

### Examples

- `2025.01.27.0` - First build on January 27, 2025
- `2025.01.27.1` - Second build on the same day
- `2025.02.15.0` - First build on February 15, 2025

### When to Increment

- **Date (YYYY.MM.DD):** set to the day of the build. The patch resets to `.0` when the date changes.
- **Patch (.patch):** increments by one for every build on the same day, whatever the reason (hotfix, planned release, or another iteration).

### Generating Today's Version

```bash
# First build of the day (patch = 0)
date +%Y.%m.%d.0
```

For later builds on the same day, increment the patch number by hand.

## Best Practices

### Coordinate Frontend and Backend Releases

When frontend and backend changes depend on each other, build both from the same commit, and deploy them together.

### Tag Git Commits

After building a release, you can tag the git commit to keep a permanent reference to the code that produced it:

```bash
git tag 2025.01.27.0
git push origin 2025.01.27.0
```

### Use the Commit SHA for Debugging

To run an exact build, reference the SHA tag:

```yaml
image: registry.gitlab.com/<namespace>/yew-monorepo/backend:<commit-sha>
```

## Image Registries

### GitLab Container Registry

**Location:** `registry.gitlab.com/<namespace>/yew-monorepo/` (the exact path is `REGISTRY_IMAGE` in `infra/homelab/build-and-push.sh`)

**Images:** `backend`, `frontend`, `agent`, `website`, `docs`, `api-docs`, `proxy`, `answers`

To see tags, go to **Deploy → Container Registry** in the GitLab project and open an image.

### GitHub Container Registry (ghcr.io)

**Location:** `ghcr.io/<owner>/`

**Images:** `yew-backend`, `yew-frontend`, `yew-docs`, `yew-website`

To see tags, open **Packages** in the repository's right sidebar.

## Troubleshooting

### GitLab Job Fails With "Set VERSION_TAG when starting the pipeline"

**Cause:** `VERSION_TAG` was not set, so it kept the placeholder `yyyy.mm.dd.version`.

**Solution:** Set `VERSION_TAG` to a real CalVer value (`YYYY.MM.DD.patch`) when you start the pipeline.

### Image Tagged as "latest" When I Specified a Version

This is expected. Both `build-and-push.sh` and every GitLab CI build job tag every build as `:latest` in addition to the version, on any branch.

### build-and-push.sh Says "push before building"

**Cause:** `HEAD` is not on `origin/main`.

**Solution:** Push your commit to `main` on `origin` first, then run the script again.

## Related Documentation

- [Why CalVer?](../what-we-picked/why-calver.md) - Explanation of our versioning strategy
- [Install With Docker](/homelab/installation/docker) - Using versioned images in docker-compose
- [Architecture](../getting-started/architecture.md) - System architecture overview

# --- OCR tool builder: compile subtile-ocr (Rust) for image-subtitle OCR ---
# Built in its own stage (bookworm, to match node:24-bookworm-slim's base ABI) so the
# Rust toolchain never lands in the runtime image - only the binary is copied
# over. Used by the Jellyfin integration to OCR image subtitle tracks
# (DVDSUB/VobSub, PGS); see backend/src/integration/jellyfin/image-subtitle-ocr.ts.
FROM rust:1-slim-bookworm AS ocr-builder
RUN apt-get update && apt-get install -y --no-install-recommends \
      clang pkg-config libtesseract-dev libleptonica-dev \
  && rm -rf /var/lib/apt/lists/*
RUN cargo install subtile-ocr --root /usr/local

FROM node:24-bookworm-slim

# Root working directory
WORKDIR /app

# Image-subtitle OCR runtime: mkvextract (pull the bitmap sub track out of the
# MKV Jellyfin serves for DVDSUB), ffmpeg (transcode raw PGS .sup into a
# dvdsub-in-MKV so the same mkvextract path applies), Tesseract + ALL language
# data (we OCR every subtitle language, matching how we index every text
# subtitle), and the subtile-ocr binary built above. Only image-subtitle tracks
# ever invoke these - a text-only deployment never touches them. The
# tesseract-ocr-all image-size cost is accepted for now; revisit when
# integrations/their deps load dynamically (Home Assistant style).
#
# smbclient reads network shares for the SMB integration.
RUN apt-get update && apt-get install -y --no-install-recommends \
      mkvtoolnix ffmpeg tesseract-ocr tesseract-ocr-all \
      smbclient \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ocr-builder /usr/local/bin/subtile-ocr /usr/local/bin/subtile-ocr

# Enable pnpm via corepack
RUN corepack enable && corepack prepare pnpm@10 --activate

# Copy shared base tsconfig (used by backend/tsconfig.json via "extends")
COPY tsconfig.base.json ./tsconfig.base.json

# Copy backend manifests and config
COPY backend/package.json ./backend/package.json
COPY backend/pnpm-lock.yaml ./backend/pnpm-lock.yaml
COPY backend/nest-cli.json ./backend/nest-cli.json
COPY backend/tsconfig.json ./backend/tsconfig.json
COPY backend/tsconfig.build.json ./backend/tsconfig.build.json

# Copy backend source
COPY backend/src ./backend/src

# Build backend
WORKDIR /app/backend

RUN pnpm install --frozen-lockfile \
  && pnpm run build

# Remove source files but keep dependencies
# Don't prune dependencies as NestJS needs runtime deps that may be in devDependencies
RUN rm -rf src

# Deployed version, passed in by CI from the pipeline's VERSION_TAG. Feeds
# both the /health version field and the startup version log (main.ts).
# Placed after the build so a version change doesn't bust the build cache.
ARG VERSION_TAG=unknown
ENV APP_VERSION=${VERSION_TAG}

EXPOSE 8443

# Migrations (Postgres, then OpenSearch) run unconditionally before
# the app starts, matching how n8n/Nextcloud run migrations at boot for
# self-hosted deployments - not an app-level flag that could silently
# decide not to run. SKIP_MIGRATIONS=true is a narrow recovery escape
# hatch (mirrors n8n's N8N_SKIP_MIGRATIONS) for a boot where the schema
# is already known-correct, e.g. right after a raw DB restore.
#
# The final `exec node ...` (bypassing `pnpm run start:prod`) matters:
# without it, this shell (PID 1) stays alive as the parent of pnpm's own
# child node process, several layers removed from the actual server.
# `docker stop` only ever sends SIGTERM to PID 1, and a shell does not
# forward signals to its children by default - the real server process
# never saw the signal at all, so it never got the chance to run its own
# graceful-shutdown handling (see main.ts), and `docker stop` hit its
# full grace-period timeout before force-killing everything. `exec`
# replaces this shell with node directly, so node becomes (or is
# directly reachable as) PID 1 and receives the signal itself. Trello
# card gOaIaVmj.
#
# PURPOSE=integration (the integration task worker, Epic Ur41rC5J Phase 4)
# has no database or OpenSearch access by design, so it never runs
# migrations - the API container (PURPOSE=api or unset) owns them.
CMD ["sh", "-c", "[ \"$SKIP_MIGRATIONS\" = \"true\" ] || [ \"$PURPOSE\" = \"integration\" ] || (pnpm run migration-pg:run:prod && pnpm run migration-opensearch:run:prod) && exec node --enable-source-maps dist/main"]

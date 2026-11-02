FROM node:20-slim

# Root working directory
WORKDIR /app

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

EXPOSE 8443

# Migrations (Postgres, then OpenSearch) run unconditionally before
# the app starts, matching how n8n/Nextcloud run migrations at boot for
# self-hosted deployments - not an app-level flag that could silently
# decide not to run. SKIP_MIGRATIONS=true is a narrow recovery escape
# hatch (mirrors n8n's N8N_SKIP_MIGRATIONS) for a boot where the schema
# is already known-correct, e.g. right after a raw DB restore.
CMD ["sh", "-c", "[ \"$SKIP_MIGRATIONS\" = \"true\" ] || (pnpm run migration-pg:run:prod && pnpm run migration-opensearch:run:prod) && pnpm run start:prod"]

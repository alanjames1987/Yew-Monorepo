# Dockerfile at repo root (Yew-Monorepo/Dockerfile.backend)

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

CMD ["pnpm", "run", "start:prod"]

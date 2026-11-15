FROM node:20-slim

# Root working directory
WORKDIR /app

# Enable pnpm via corepack
RUN corepack enable && corepack prepare pnpm@10 --activate

# Shared base tsconfig for the monorepo
COPY tsconfig.base.json ./tsconfig.base.json

# Copy frontend manifests and config
COPY frontend/components.json ./frontend/components.json
COPY frontend/entrypoint.sh ./frontend/entrypoint.sh
COPY frontend/push-version.js ./frontend/push-version.js
COPY frontend/index.html ./frontend/index.html
COPY frontend/package.json ./frontend/package.json
COPY frontend/pnpm-lock.yaml ./frontend/pnpm-lock.yaml
COPY frontend/postcss.config.js ./frontend/postcss.config.js
COPY frontend/svelte.config.js ./frontend/svelte.config.js
COPY frontend/tailwind.config.js ./frontend/tailwind.config.js
COPY frontend/tsconfig.json ./frontend/tsconfig.json
COPY frontend/tsconfig.node.json ./frontend/tsconfig.node.json
COPY frontend/vite.config.ts ./frontend/vite.config.ts

# Copy frontend source and assets
COPY frontend/src ./frontend/src
COPY frontend/public ./frontend/public

WORKDIR /app/frontend

RUN pnpm install --frozen-lockfile \
  && pnpm run build \
  && pnpm prune --prod

# The deployed version, passed in by CI from the pipeline's VERSION_TAG.
# Kept out of the build/install layers above (it changes every build) and
# out of the JS bundle - entrypoint.sh reads $VERSION at container start and
# writes dist/version.json, so /version.json is generated at runtime rather
# than baked into the app. Defaults to "unknown" for local builds.
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

EXPOSE 3000

RUN chmod +x /app/frontend/entrypoint.sh

ENTRYPOINT ["/app/frontend/entrypoint.sh"]

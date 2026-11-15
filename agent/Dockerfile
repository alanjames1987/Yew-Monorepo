FROM node:20-slim

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10 --activate

# Shared build-tooling config only (compiler flags) - not application
# code. The agent otherwise imports nothing from any other project in
# this monorepo; all cross-service communication is over the network
# (MCP, the bootstrap HTTP request, SSE), never shared code.
COPY tsconfig.base.json ./tsconfig.base.json

COPY agent/package.json ./agent/package.json
COPY agent/pnpm-lock.yaml ./agent/pnpm-lock.yaml
COPY agent/tsconfig.json ./agent/tsconfig.json
COPY agent/tsconfig.build.json ./agent/tsconfig.build.json

COPY agent/src ./agent/src

WORKDIR /app/agent

RUN pnpm install --frozen-lockfile \
  && pnpm run build

RUN rm -rf src

EXPOSE 8600

# Deployed version, passed in by CI from VERSION_TAG; emitted as a startup
# version log (app.ts) for Loki.
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

CMD ["node", "--enable-source-maps", "dist/app.js"]

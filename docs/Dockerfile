# Multi-stage build for smaller final image
FROM node:24-slim AS builder

ARG VERSION_TAG=unknown

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json ./

# Install all dependencies (including dev) needed for build
RUN npm ci --ignore-scripts

# Copy configuration files
COPY tsconfig.json ./
COPY docusaurus.config.ts ./
COPY sidebars.ts ./
COPY sidebars-developers.ts ./

# Copy source and assets
COPY homelab ./homelab
COPY developer-docs ./developer-docs
COPY blog ./blog
COPY src ./src
COPY static ./static

# Bake the deployed version into a static file Docusaurus copies into build/ verbatim
RUN echo "{\"version\": \"${VERSION_TAG}\"}" > static/version.json

# Build the Docusaurus site
RUN npm run build

# Production stage
FROM node:24-slim

WORKDIR /app

# Copy built artifacts and package files
COPY --from=builder /app/build ./build
COPY --from=builder /app/package*.json ./

# Copy config files needed by docusaurus serve
COPY --from=builder /app/docusaurus.config.ts ./
COPY --from=builder /app/sidebars.ts ./
COPY --from=builder /app/sidebars-developers.ts ./
COPY --from=builder /app/tsconfig.json ./

# Install only production dependencies for serving
RUN npm ci --omit=dev --ignore-scripts

ENV NODE_ENV=production

# Deployed version (re-declared here; ARGs don't cross build stages), from
# CI's VERSION_TAG build-arg - pushed to Loki at startup (push-version.js).
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

# Startup version pusher (see push-version.js), run fire-and-forget from CMD.
COPY push-version.js ./push-version.js

EXPOSE 3000

# Push the running version to Loki (filter event="service.version", Trello
# card 3D7Vh00s) fire-and-forget so it never blocks startup, then hand off to
# the Docusaurus static server (exec so it's PID 1 and receives signals).
CMD sh -c "node push-version.js & exec npm run serve -- --host 0.0.0.0 --port 3000"

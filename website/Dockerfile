# Stage 1: Build
FROM node:20-alpine AS build

ARG VERSION_TAG=unknown

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json ./

# Install dependencies
# --no-audit --no-fund: skip the audit/fund network calls - npm's own
# advisory/funding lookups have been flaky enough in some build
# environments to leave npm ci in a broken half-installed state
# (reports a clean exit, but node_modules ends up incomplete, see
# runtime stage below) even though the actual package install is done.
RUN npm ci --no-audit --no-fund

# Copy source
COPY . .

# Bake the deployed version into a static file Astro copies into dist/ verbatim
RUN echo "{\"version\": \"${VERSION_TAG}\"}" > public/version.json

# Build project
RUN npm run build

# Stage 2: Runtime
FROM node:20-alpine AS runtime

WORKDIR /app

# Copy built files and production deps
COPY --from=build /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=build /app/dist ./dist

# Copy config file needed by Astro preview
COPY --from=build /app/astro.config.mjs ./

# Deployed version (re-declared here; ARGs don't cross build stages), from
# CI's VERSION_TAG build-arg - pushed to Loki at startup (push-version.js).
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

# Startup version pusher (see push-version.js), run fire-and-forget from CMD.
COPY push-version.js ./push-version.js

EXPOSE 4321

# Push the running version to Loki (filter event="service.version", Trello
# card 3D7Vh00s) fire-and-forget so it never blocks startup, then hand off to
# Astro's preview server (exec so it's PID 1 and receives signals). Bind
# 0.0.0.0 for external access.
CMD sh -c "node push-version.js & exec npm run preview -- --host 0.0.0.0"

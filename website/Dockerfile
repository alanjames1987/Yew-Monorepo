# Stage 1: Build
FROM node:24-alpine AS build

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
FROM node:24-alpine AS runtime

WORKDIR /app

# Copy built files and production deps
COPY --from=build /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=build /app/dist ./dist


# Deployed version (re-declared here; ARGs don't cross build stages), from
# CI's VERSION_TAG build-arg - pushed to Loki at startup (push-version.js).
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

# Startup version pusher (see push-version.js), run fire-and-forget from CMD.
COPY push-version.js ./push-version.js

# Astro's Node server: the built pages, plus the Integrations pages it renders
# on each request from the live API (CANKNOWPY_API_URL, https://api.canknowpy.com by
# default)
ENV HOST=0.0.0.0
ENV PORT=8443
EXPOSE 8443

# Push the running version to Loki (filter event="service.version", Trello
# card 3D7Vh00s) fire-and-forget so it never blocks startup, then hand off to
# the server (exec so it's PID 1 and receives signals).
CMD sh -c "node push-version.js & exec node ./dist/server/entry.mjs"

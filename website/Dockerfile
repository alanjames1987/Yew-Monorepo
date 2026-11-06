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

EXPOSE 4321

# Serve using Astro's preview server
# Bind to 0.0.0.0 to allow external access
CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0"]

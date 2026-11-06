# Multi-stage build for smaller final image
FROM node:20-slim AS builder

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
COPY docs ./docs
COPY developer-docs ./developer-docs
COPY blog ./blog
COPY src ./src
COPY static ./static

# Bake the deployed version into a static file Docusaurus copies into build/ verbatim
RUN echo "{\"version\": \"${VERSION_TAG}\"}" > static/version.json

# Build the Docusaurus site
RUN npm run build

# Production stage
FROM node:20-slim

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

EXPOSE 3000

# Serve the static build
CMD ["npm", "run", "serve", "--", "--host", "0.0.0.0", "--port", "3000"]

# Stage 1: Build
FROM node:20-alpine AS build

ARG VERSION_TAG=unknown

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci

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
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

# Copy config file needed by Astro preview
COPY --from=build /app/astro.config.mjs ./

EXPOSE 4321

# Serve using Astro's preview server
# Bind to 0.0.0.0 to allow external access
CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0"]

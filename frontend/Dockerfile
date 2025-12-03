FROM node:20-slim

# Root working directory
WORKDIR /app

# Enable pnpm via corepack
RUN corepack enable && corepack prepare pnpm@10 --activate

# Shared base tsconfig for the monorepo
COPY tsconfig.base.json ./tsconfig.base.json

# Copy frontend manifests and config
COPY frontend/package.json ./frontend/package.json
COPY frontend/pnpm-lock.yaml ./frontend/pnpm-lock.yaml
COPY frontend/tsconfig.json ./frontend/tsconfig.json
COPY frontend/next.config.mjs ./frontend/next.config.mjs

# Copy frontend source and assets
COPY frontend/src ./frontend/src
COPY frontend/public ./frontend/public

# Build Next.js app
WORKDIR /app/frontend

RUN pnpm install --frozen-lockfile \
  && pnpm run build \
  && pnpm prune --prod

# Optional: remove TypeScript and source files if you only need the build output
# and node_modules at runtime. Adjust paths to what you actually use.
# RUN rm -f tsconfig.json && rm -rf src app

ENV NODE_ENV=production

EXPOSE 3000

# Next.js production server
# This assumes "start" is configured as "next start" in package.json
CMD ["pnpm", "run", "start"]

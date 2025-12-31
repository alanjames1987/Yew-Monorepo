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
COPY frontend/tailwind.config.ts ./frontend/tailwind.config.ts
COPY frontend/postcss.config.mjs ./frontend/postcss.config.mjs
COPY frontend/components.json ./frontend/components.json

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
ENV HOSTNAME=0.0.0.0

EXPOSE 3000

# Next.js production server
# Bind to 0.0.0.0 to allow external access
CMD ["pnpm", "run", "start"]

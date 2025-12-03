FROM node:20-slim

# Root working directory
WORKDIR /app

# Copy docs manifests and config
COPY docs/package.json ./docs/package.json
COPY docs/package-lock.json ./docs/package-lock.json
COPY docs/tsconfig.json ./docs/tsconfig.json
COPY docs/docusaurus.config.ts ./docs/docusaurus.config.ts
COPY docs/sidebars.ts ./docs/sidebars.ts

# Copy docs source and assets
COPY docs/docs ./docs/docs
COPY docs/blog ./docs/blog
COPY docs/src ./docs/src
COPY docs/static ./docs/static

# Build Docusaurus site
WORKDIR /app/docs

RUN npm ci --omit=dev --ignore-scripts \
  && npm run build

# Optional: clean up source files to reduce image size
# The build output is in the 'build/' directory
# RUN rm -rf docs blog src tsconfig.json docusaurus.config.ts sidebars.ts

ENV NODE_ENV=production

EXPOSE 3000

# Serve the static build with Docusaurus serve
# Note: For production, consider using nginx or another static file server
CMD ["npm", "run", "serve", "--", "--host", "0.0.0.0", "--port", "3000"]

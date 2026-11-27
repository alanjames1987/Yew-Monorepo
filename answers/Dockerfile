FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    # Behind Traefik: read the visitor's address from X-Forwarded-For (the
    # last hop, which Traefik adds), so rate limits are per visitor, not
    # per proxy.
    ADDRESS_HEADER=X-Forwarded-For \
    XFF_DEPTH=1
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
EXPOSE 3000
USER node
CMD ["node", "build"]

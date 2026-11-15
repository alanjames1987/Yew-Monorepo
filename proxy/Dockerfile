FROM node:20-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends tor \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY src ./src
COPY torrc /etc/tor/torrc
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# 9050 = SOCKS5 data port (headless-crawler proxies through this).
# 8080  = HTTP control API (/rotate-identity, /healthz).
# ControlPort (9051) is intentionally not exposed - only this container's
# own entrypoint/server ever needs it.
EXPOSE 9050 8080

# Deployed version, passed in by CI from VERSION_TAG; emitted as a startup
# version log (src/server.js) for Loki.
ARG VERSION_TAG=unknown
ENV VERSION=${VERSION_TAG}

ENTRYPOINT ["/entrypoint.sh"]

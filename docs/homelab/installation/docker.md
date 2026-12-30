---
title: Install With Docker
sidebar_label: Docker
---

# Install With Docker

**Objective:** run Canknowpy on your own machine with Docker Compose.

**Done when:** the Canknowpy web app opens in your browser at `http://localhost:3000`.

## Before You Start

You need:

- **Docker Engine with Docker Compose v2.23.1 or newer.** The Compose file below uses an inline `configs` block, which older versions don't support. Check with `docker compose version`.
- **An x86_64 (amd64) machine.** The Canknowpy images are built for x86_64 only.
- **Memory for OpenSearch.** OpenSearch reserves 1 GB of heap by default, on top of what the other containers use.

## The Five Containers

| Container | What it does |
|---|---|
| `postgres` | Stores Canknowpy's data. It also holds a second database, `hatchet`, for the task queue. |
| `opensearch` | The search index. It has no published port, so only the backend can reach it. |
| `hatchet` | The task queue that runs integration syncs. |
| `backend` | The API on port `8443`, plus the workers that sync your integrations. |
| `frontend` | The web app on port `3000`. |

All data is kept in Docker named volumes, so it survives restarts and upgrades.

## 1. Create the Compose File

Make a folder for Canknowpy, and save the file below in it as `docker-compose.yaml`. Run every `docker compose` command on this page from this folder.

The file holds no passwords or keys. Those go in a separate `.env` file in step 2, which Docker Compose reads from the same folder. That way you can keep `docker-compose.yaml` in Git without publishing your secrets.

```yaml title="docker-compose.yaml"
name: canknowpy

networks:
  canknowpy:

volumes:
  postgres:
  opensearch:
  hatchet-config:

configs:
  # Runs once, when the postgres volume is first created.
  create-hatchet-database:
    content: |
      CREATE DATABASE hatchet;

services:
  postgres:
    image: postgres:17
    restart: unless-stopped
    environment:
      POSTGRES_USER: canknowpy
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
      POSTGRES_DB: canknowpy
    configs:
      - source: create-hatchet-database
        target: /docker-entrypoint-initdb.d/10-create-hatchet-database.sql
    volumes:
      - postgres:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U canknowpy']
      interval: 5s
      timeout: 5s
      retries: 20
    networks:
      canknowpy:
        aliases:
          - canknowpy-postgres

  opensearch:
    image: opensearchproject/opensearch:3.5.0
    restart: unless-stopped
    environment:
      discovery.type: single-node
      # Only the backend can reach OpenSearch (no published port), so the
      # security plugin is off.
      DISABLE_SECURITY_PLUGIN: 'true'
      DISABLE_INSTALL_DEMO_CONFIG: 'true'
      OPENSEARCH_JAVA_OPTS: -Xms1g -Xmx1g
    ulimits:
      memlock:
        soft: -1
        hard: -1
      nofile:
        soft: 65536
        hard: 65536
    volumes:
      - opensearch:/usr/share/opensearch/data
    healthcheck:
      test: ['CMD-SHELL', 'curl -sf http://localhost:9200/_cluster/health || exit 1']
      interval: 10s
      timeout: 5s
      retries: 30
      start_period: 30s
    networks:
      canknowpy:
        aliases:
          - canknowpy-opensearch

  hatchet:
    image: ghcr.io/hatchet-dev/hatchet/hatchet-lite:v0.114.2
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgresql://canknowpy:${POSTGRES_PASSWORD}@canknowpy-postgres:5432/hatchet?sslmode=disable
      SERVER_URL: http://localhost:8888
      SERVER_AUTH_COOKIE_DOMAIN: localhost
      SERVER_AUTH_SET_EMAIL_VERIFIED: 't'
      SERVER_GRPC_BIND_ADDRESS: 0.0.0.0
      SERVER_GRPC_PORT: 7077
      SERVER_GRPC_INSECURE: 't'
      SERVER_GRPC_BROADCAST_ADDRESS: canknowpy-hatchet:7077
      SERVER_INTERNAL_CLIENT_INTERNAL_GRPC_BROADCAST_ADDRESS: canknowpy-hatchet:7077
    volumes:
      - hatchet-config:/config
    networks:
      canknowpy:
        aliases:
          - canknowpy-hatchet

  backend:
    image: alanjames1987/yewsearch-backend:latest
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
      opensearch:
        condition: service_healthy
      hatchet:
        condition: service_started
    environment:
      NODE_ENV: production
      SERVICE_NAME: canknowpy-backend
      HTTP_PORT: 8443
      INTEGRATIONS_ENABLED: 'true'

      # The addresses your browser uses to reach Canknowpy.
      BACKEND_URL: http://localhost:8443
      FRONTEND_URL: http://localhost:3000
      CORS_ORIGINS: http://localhost:3000
      # Where Google sends you back after you connect Gmail or Calendar.
      OAUTH_REDIRECT_BASE_URL: http://localhost:8443

      POSTGRES_URL: canknowpy-postgres
      POSTGRES_PORT: 5432
      POSTGRES_USERNAME: canknowpy
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: canknowpy

      OPENSEARCH_HOST: canknowpy-opensearch
      OPENSEARCH_PORT: 9200

      HATCHET_CLIENT_TOKEN: ${HATCHET_CLIENT_TOKEN}
      HATCHET_CLIENT_HOST_PORT: canknowpy-hatchet:7077
      HATCHET_CLIENT_TLS_STRATEGY: none
      HATCHET_CLIENT_API_URL: http://canknowpy-hatchet:8888

      SESSION_SECRET: ${SESSION_SECRET:?Set SESSION_SECRET in .env}

      LOGGING_ENABLED: 'true'
      TRACING_ENABLED: 'false'
      METRICS_ENABLED: 'false'
    ports:
      - '8443:8443'
    networks:
      canknowpy:
        aliases:
          - canknowpy-backend

  frontend:
    image: alanjames1987/yewsearch-frontend:latest
    restart: unless-stopped
    depends_on:
      - backend
    environment:
      NODE_ENV: production
      # The backend address your browser uses. Same as BACKEND_URL above.
      BACKEND_URL: http://localhost:8443
    ports:
      - '3000:3000'
    networks:
      - canknowpy
```

## 2. Create the `.env` File

Run this in the same folder. It creates `.env` with a random Postgres password and session secret, and an empty line for the Hatchet token you create in step 4:

```bash
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 32)
SESSION_SECRET=$(openssl rand -hex 32)
HATCHET_CLIENT_TOKEN=
EOF
chmod 600 .env
```

`chmod 600` lets only your user read it. If you keep the folder in Git, add `.env` to `.gitignore`.

The Postgres password is also part of Hatchet's database URL, where characters like `@`, `:` and `/` break the URL. `openssl rand -hex` only uses `0`–`9` and `a`–`f`, so it's safe there. If your machine doesn't have `openssl`, `tr -dc a-f0-9 < /dev/urandom | head -c 64` makes the same kind of value.

## 3. Set OpenSearch's Memory Limit (Linux Only)

OpenSearch won't start unless the host allows enough memory maps:

```bash
sudo sysctl -w vm.max_map_count=262144
```

To keep the setting after a reboot, add `vm.max_map_count=262144` to `/etc/sysctl.conf`. Docker Desktop on macOS and Windows already has a high enough value.

## 4. Create the Hatchet Token

The backend needs a token to talk to Hatchet. Hatchet generates the keys that sign the token on its first start, so the token can only be created once Hatchet is running.

Start Postgres and Hatchet on their own:

```bash
docker compose up -d postgres hatchet
```

Check that Hatchet is running:

```bash
docker compose ps hatchet
```

Its status should be `Up`. Then create the token and save it in `.env`:

```bash
TOKEN=$(docker compose exec -T hatchet /hatchet-admin token create \
  --config /config --tenant-id 707d0855-80ab-4e1f-a156-f1c4546cbf52 --name canknowpy) \
  && sed -i.bak "s/^HATCHET_CLIENT_TOKEN=.*/HATCHET_CLIENT_TOKEN=$TOKEN/" .env \
  && rm .env.bak
```

The tenant id is Hatchet's built-in default tenant, so use it exactly as written. Afterwards, the `HATCHET_CLIENT_TOKEN=` line in `.env` has a long token after it.

If the command fails with `could not create session store`, Hatchet is still setting itself up. Wait a few seconds and run it again.

You only do this once. The token keeps working as long as the `hatchet-config` volume exists.

## 5. Start Canknowpy

```bash
docker compose up -d
```

This starts the remaining containers. The backend waits for Postgres and OpenSearch to report healthy, then runs its database migrations before it starts serving. Check that everything is up:

```bash
docker compose ps
```

Every container should be `Up`, and `postgres` and `opensearch` should be `healthy`. If the backend keeps restarting, read its log:

```bash
docker compose logs backend --tail 100
```

## 6. Open Canknowpy

Go to `http://localhost:3000`. On a new install, Canknowpy takes you to **Sign Up** to create the first account and its organization. Continue with [First-Time Setup](/homelab/installation/first-time-setup).

## Letting People Sign Up

After the first account, nobody can sign up on their own: people join by [invitation](/homelab/admin/users#inviting-someone). That's what most homelabs want, since anyone who can reach the page could otherwise make an account.

To let anyone who can reach Canknowpy sign up, add `ALLOW_SIGNUP: 'true'` to the `backend` service's `environment` and run `docker compose up -d` again. Each person who signs up gets an account and an organization of their own, and sees nothing in yours until you invite them and they accept. The login page shows a **Sign up** link while it's on. Leave it unset (or `'false'`) to keep sign-up closed.

Model configs (embedding, summary, citation, rerank and agent) can point at any address, including ones on your own network, such as an Ollama server on the LAN or on the same machine. If you open sign-up to people you don't fully trust, also add `ALLOW_PRIVATE_ADDRESSES: 'false'` to the `backend` service (and to `agent` if you run it), so nobody can use a model config to reach other machines and services on your network. Those configs can then only use public addresses. Link-local addresses (`169.254.x.x`, where cloud servers keep their metadata service) are refused either way.

## Reaching Canknowpy From Another Machine

The web app runs in your browser and calls the backend directly, so the addresses in the Compose file must be ones your browser can reach. They're set in five places:

| Setting | Service | Default |
|---|---|---|
| `BACKEND_URL` | `backend` | `http://localhost:8443` |
| `OAUTH_REDIRECT_BASE_URL` | `backend` | `http://localhost:8443` |
| `FRONTEND_URL` | `backend` | `http://localhost:3000` |
| `CORS_ORIGINS` | `backend` | `http://localhost:3000` |
| `BACKEND_URL` | `frontend` | `http://localhost:8443` |

To use Canknowpy from other devices, change the `8443` addresses to the backend's address and the `3000` addresses to the web app's, using the machine's LAN address (for example `http://192.168.1.50:8443` and `http://192.168.1.50:3000`). Then run `docker compose up -d` again.

For HTTPS or a domain name, put a reverse proxy (Traefik, Caddy, nginx) in front of the two ports and use the addresses the proxy serves. The Compose file doesn't include a proxy, because it depends on how you expose your network.

:::note Google integrations need HTTPS or localhost
Google only sends you back to an `https` address or to `localhost`, never to a plain LAN IP. If you plan to connect Gmail, Google Calendar or Google Drive from another device, give the backend an HTTPS address first. See [Gmail](/homelab/integrations/gmail), [Google Calendar](/homelab/integrations/google-calendar) or [Google Drive](/homelab/integrations/google-drive).
:::

To publish on different host ports, change the left side of the `ports` entries (for example `'9000:3000'`), and update the addresses to match.

## Behind Traefik

**Objective:** serve Canknowpy over HTTPS on your own host names, through a Traefik you already run.

**Done when:** `https://canknowpy.example.home` opens Canknowpy, and you're still logged in after reloading the page.

The web app and the backend are separate addresses, so Traefik needs two host names: one for the web app, such as `canknowpy.example.home`, and one for the backend, such as `api.canknowpy.example.home`. Both must be under the same domain (here `example.home`). The login cookie belongs to the backend's host name, and the browser only sends it with the web app's requests when the two share a domain.

This assumes Traefik runs in Docker with an HTTPS entrypoint named `websecure`, a certificate resolver named `letsencrypt`, and a Docker network named `traefik` that it routes through. Change those names below if yours are different. You also need Docker Compose 2.24.4 or newer here, for `!reset`.

1. Save the file below as `traefik.yaml`, in the same folder as `docker-compose.yaml`, with your host names in place of the examples:

   ```yaml title="traefik.yaml"
   networks:
     traefik:
       external: true

   services:
     backend:
       environment:
         BACKEND_URL: https://api.canknowpy.example.home
         OAUTH_REDIRECT_BASE_URL: https://api.canknowpy.example.home
         FRONTEND_URL: https://canknowpy.example.home
         CORS_ORIGINS: https://canknowpy.example.home
       labels:
         - traefik.enable=true
         - traefik.docker.network=traefik
         - traefik.http.routers.canknowpy-backend.rule=Host(`api.canknowpy.example.home`)
         - traefik.http.routers.canknowpy-backend.entrypoints=websecure
         - traefik.http.routers.canknowpy-backend.tls.certresolver=letsencrypt
         - traefik.http.services.canknowpy-backend.loadbalancer.server.port=8443
       # Only reachable through Traefik
       ports: !reset []
       networks:
         - traefik

     frontend:
       environment:
         BACKEND_URL: https://api.canknowpy.example.home
       labels:
         - traefik.enable=true
         - traefik.docker.network=traefik
         - traefik.http.routers.canknowpy-frontend.rule=Host(`canknowpy.example.home`)
         - traefik.http.routers.canknowpy-frontend.entrypoints=websecure
         - traefik.http.routers.canknowpy-frontend.tls.certresolver=letsencrypt
         - traefik.http.services.canknowpy-frontend.loadbalancer.server.port=3000
       ports: !reset []
       networks:
         - traefik
   ```

   It changes the five addresses from [Reaching Canknowpy From Another Machine](#reaching-canknowpy-from-another-machine) to the HTTPS ones, joins both containers to Traefik's network, and stops publishing ports `3000` and `8443` on the host, so Canknowpy is only reachable through Traefik.

2. Start Canknowpy with both files:

   ```bash
   docker compose -f docker-compose.yaml -f traefik.yaml up -d
   ```

   From now on, pass both `-f` flags to every command, including `pull`, `logs` and `down`. If you use the [agent](/homelab/add-ons/agent) or the [web crawler](/homelab/add-ons/web-crawler), add their files too.

3. Open `https://canknowpy.example.home`, log in, and reload the page. You should stay logged in.

If you're logged out on every reload, the two host names aren't under the same domain, or `BACKEND_URL` doesn't match the backend's host name.

With an `https` backend address, Gmail and Google Calendar work from any device. Use `https://api.canknowpy.example.home` as the base of the redirect URI in your Google client.

### Caddy, nginx and Other Proxies

Other proxies need the same two host names and the same five addresses. Keep the `ports` entries so the proxy can reach the containers, and point one host name at port `3000` and the other at `8443`. For example, with Caddy running on the same machine:

```text title="Caddyfile"
canknowpy.example.home {
    reverse_proxy localhost:3000
}

api.canknowpy.example.home {
    reverse_proxy localhost:8443
}
```

## Updating

```bash
docker compose pull
docker compose up -d
```

Database migrations run automatically when the backend starts.

The `latest` image tags always get the newest release. To control when you upgrade, replace `latest` on the `backend` and `frontend` images with a release, such as `2026.11.26.0`, and keep both on the same release. Versions are dates: `2026.11.26.0` is the first build on 26 November 2026 and `2026.11.26.1` the second.

If you use the [agent](/homelab/add-ons/agent) or the [web crawler](/homelab/add-ons/web-crawler), replace `latest` with the same release on their Canknowpy images too: `yewsearch-agent` in `agent.yaml` and `yewsearch-proxy` in `crawler.yaml`. The crawler's browser image (`browserless/chromium`) isn't part of Canknowpy and stays on `latest`.

The images come from Docker Hub. The same images are also on GitHub's registry: use `ghcr.io/alanjames1987/yewsearch-backend` and so on instead, if you prefer it or reach Docker Hub's pull limit.

## Backing Up

Everything lives in three named volumes. Back up all three:

- **`postgres`**: all of Canknowpy's data, plus Hatchet's database.
- **`hatchet-config`**: Hatchet's signing keys. Without them, the Hatchet token in your `.env` file stops working.
- **`opensearch`**: the search index, including your embeddings. Canknowpy doesn't rebuild it from Postgres on its own. Without a backup, you'd have to create your embedding configs again, then delete and re-add each integration so its first sync indexes everything again.

Keep a copy of your `.env` file as well, since it holds your secrets. Without its Postgres password, a restored `postgres` volume can't be opened.

## Troubleshooting

If a container won't start, read its log, replacing `backend` with the container's name:

```bash
docker compose logs backend --tail 100
```

**Still stuck?** Ask at [answers.canknowpy.com](https://answers.canknowpy.com). It searches these docs with Canknowpy and writes an answer with links to the pages it used.

## Next Steps

- [First-Time Setup](/homelab/installation/first-time-setup)
- Add the [web crawler](/homelab/add-ons/web-crawler) or the [agent](/homelab/add-ons/agent)

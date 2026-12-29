# Yew Proxy

A Tor proxy for the web crawler add-on: a homelab privacy feature.

When Yew crawls a website for you, the requests come from your own
network, and every site you crawl would otherwise see your home IP
address. Running the crawler's traffic through Tor keeps your home address
private. This is what Tor is built for. It's free and legal, just slow,
and slow is fine for a crawler that works in the background.

It's part of the optional web crawler add-on. Two things talk to it: the
crawler's headless browser sends its traffic through the SOCKS port, and the
backend's Crawler integration calls `/rotate-identity` (see below).

## What's Inside

- `tor`, configured via `torrc` with `ControlPort 127.0.0.1:9051` (cookie
  auth, localhost-only) and `SocksPort 0.0.0.0:9050` (reachable from other
  containers on the compose network).
- A small dependency-free Node HTTP server (`src/server.js`) exposing:
  - `GET /healthz` - returns 200 once Tor's own bootstrap percentage
    (queried via the control port) reaches 100, not just when the SOCKS
    port opens (which happens much earlier and does not mean Tor can
    actually route traffic yet).
  - `POST /rotate-identity` - authenticates to the control port and sends
    `SIGNAL NEWNYM`. Requires `Authorization: Bearer $CANKNOWPY_PROXY_TOKEN`;
    returns 503 if `CANKNOWPY_PROXY_TOKEN` isn't set at all (on-demand rotation
    disabled rather than left open).
- A timer (`NEW_IDENTITY_INTERVAL_MINUTES`, default 10) calling the same
  rotation logic on a schedule. Set to `0` to disable and rely solely on
  `/rotate-identity`.
- Every rotation logs `Identity rotated (scheduled)` or
  `Identity rotated (on-demand)`, so `docker logs yew-proxy` shows the timer
  is actually firing.

## Who Calls `/rotate-identity`

The Crawler integration. When a rendered page comes back with a
status in the backend's `HEADLESS_CRAWLER_ROTATE_ON_STATUS` (default
`429,503`), the crawler POSTs to `HEADLESS_CRAWLER_PROXY_ROTATE_URL`
(e.g. `http://yew-proxy:8080/rotate-identity`) with
`HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN` (the same value as `CANKNOWPY_PROXY_TOKEN`),
then fails the task as retryable so it re-runs through the new exit.
`SIGNAL NEWNYM` only changes circuits for new connections; every
headless-crawler render launches a fresh browser, so the retry gets one.

## Env Vars

| Var | Default | Purpose |
| --- | --- | --- |
| `NEW_IDENTITY_INTERVAL_MINUTES` | `10` | Scheduled rotation interval. `0` disables the timer. |
| `CANKNOWPY_PROXY_TOKEN` | (unset) | Bearer token required for `/rotate-identity`. Unset = endpoint disabled. The old name `YEW_PROXY_TOKEN` still works. |
| `CANKNOWPY_PROXY_HTTP_PORT` | `8080` | Port for the control HTTP server. The old name `YEW_PROXY_HTTP_PORT` still works. |
| `TOR_CONTROL_PORT` | `9051` | Control port the server connects to. Must match `torrc`. |
| `TOR_COOKIE_PATH` | `/var/lib/tor/control_auth_cookie` | Control-port auth cookie. |
| `LOKI_URL` | (unset) | If set, logs the running version to Loki on startup. |
| `VERSION` | `unknown` | The version that log reports. Set from the `VERSION_TAG` build argument. |

The SOCKS port (9050) isn't an env var: it's fixed in `torrc`. The backend
points the headless browser at it with `HEADLESS_CRAWLER_PROXY_SERVER`
(e.g. `socks5://yew-proxy:9050`).

## Notes From Building This

- The Debian `tor` package pre-creates `/var/lib/tor` owned by the
  `debian-tor` user at image-build time; since this container runs
  everything as root (no privilege separation needed for a single-purpose
  container), `entrypoint.sh` reclaims ownership before starting Tor.
- Tor rate-limits its own `SIGNAL NEWNYM` if called too frequently
  ("Rate limiting NEWNYM request: delaying by N second(s)") - a built-in
  safety net against hammering `/rotate-identity`.

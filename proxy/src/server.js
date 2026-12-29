'use strict';

const http = require('http');

const { rotateIdentity, getBootstrapPercent } = require('./rotate');

// The YEW_ names are read as a fallback, so installs set up before the
// Canknowpy rename keep working without changing their env.
const HTTP_PORT = Number(
  process.env.CANKNOWPY_PROXY_HTTP_PORT || process.env.YEW_PROXY_HTTP_PORT || 8080,
);
const TOKEN =
  process.env.CANKNOWPY_PROXY_TOKEN || process.env.YEW_PROXY_TOKEN || '';
const INTERVAL_MINUTES = Number(process.env.NEW_IDENTITY_INTERVAL_MINUTES || 10);

function isAuthorized(req) {
  if (!TOKEN) {
    return false;
  }
  return req.headers['authorization'] === `Bearer ${TOKEN}`;
}

// A bare "can I open a TCP connection to the SOCKS port" check is not
// sufficient here - Tor opens that listener early in its own bootstrap,
// well before it has real circuits to route traffic through (confirmed
// live: the port accepts connections within ~1s of startup, but full
// bootstrap and a working circuit can take 60-90s). Query Tor's own
// reported bootstrap percentage instead, so `depends_on: service_healthy`
// in compose can't race ahead of Tor actually being usable.
async function isTorReady() {
  try {
    const percent = await getBootstrapPercent();
    return percent >= 100;
  } catch {
    return false;
  }
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') {
    isTorReady().then((ready) => {
      sendJson(res, ready ? 200 : 503, { ready });
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/rotate-identity') {
    if (!isAuthorized(req)) {
      sendJson(res, TOKEN ? 401 : 503, {
        error: TOKEN
          ? 'Unauthorized'
          : 'CANKNOWPY_PROXY_TOKEN is not configured; on-demand rotation is disabled',
      });
      return;
    }

    rotateIdentity()
      .then(() => {
        console.log('Identity rotated (on-demand)');
        sendJson(res, 200, { rotated: true });
      })
      .catch((error) => {
        console.error(`On-demand identity rotation failed: ${error.message}`);
        sendJson(res, 500, { error: error.message });
      });
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

// Push a one-shot startup "service.version" log to Loki so the proxy's
// running version is visible alongside every other service (filter
// event="service.version"). Mirrors the backend's CustomLoggerService push -
// direct HTTP POST to /loki/api/v1/push, basic-auth from the credentials
// embedded in LOKI_URL. No-ops if LOKI_URL is unset. Trello card 3D7Vh00s.
function pushVersionToLoki() {
  const lokiUrl = process.env.LOKI_URL || '';
  if (!lokiUrl) {
    return;
  }

  const version = process.env.VERSION || 'unknown';
  const environment = process.env.NODE_ENV || 'production';

  try {
    const url = new URL(lokiUrl);
    const username = url.username;
    const password = url.password;
    url.username = '';
    url.password = '';

    const lokiPushUrl = new URL('/loki/api/v1/push', url.toString());
    const headers = { 'Content-Type': 'application/json' };
    if (username && password) {
      headers.Authorization =
        'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
    }

    const payload = {
      streams: [
        {
          stream: {
            service: process.env.SERVICE_NAME || 'yew-proxy',
            environment,
            event: 'service.version',
            level: 'info',
          },
          values: [[`${Date.now()}000000`, JSON.stringify({ version })]],
        },
      ],
    };

    fetch(lokiPushUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    }).catch((error) => {
      console.error('Failed to send version to Loki:', error.message);
    });
  } catch (error) {
    console.error('Error sending version to Loki:', error);
  }
}

server.listen(HTTP_PORT, () => {
  console.log(`yew-proxy HTTP server listening on :${HTTP_PORT}`);
  // Push the running version to Loki (filter event="service.version").
  // Trello card 3D7Vh00s.
  pushVersionToLoki();
});

// Scheduled rotation - the only mechanism required for v1. Set
// NEW_IDENTITY_INTERVAL_MINUTES=0 to disable and rely solely on
// /rotate-identity.
if (INTERVAL_MINUTES > 0) {
  const intervalMs = INTERVAL_MINUTES * 60 * 1000;
  setInterval(() => {
    rotateIdentity()
      .then(() => console.log('Identity rotated (scheduled)'))
      .catch((error) => {
        console.error(`Scheduled identity rotation failed: ${error.message}`);
      });
  }, intervalMs);
  console.log(`Scheduled identity rotation every ${INTERVAL_MINUTES} minute(s)`);
} else {
  console.log('Scheduled rotation disabled (NEW_IDENTITY_INTERVAL_MINUTES=0)');
}

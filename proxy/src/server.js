'use strict';

const http = require('http');

const { rotateIdentity, getBootstrapPercent } = require('./rotate');

const HTTP_PORT = Number(process.env.YEW_PROXY_HTTP_PORT || 8080);
const TOKEN = process.env.YEW_PROXY_TOKEN || '';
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
          : 'YEW_PROXY_TOKEN is not configured; on-demand rotation is disabled',
      });
      return;
    }

    rotateIdentity()
      .then(() => sendJson(res, 200, { rotated: true }))
      .catch((error) => sendJson(res, 500, { error: error.message }));
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(HTTP_PORT, () => {
  console.log(`yew-proxy HTTP server listening on :${HTTP_PORT}`);
});

// Scheduled rotation - the only mechanism required for v1. Set
// NEW_IDENTITY_INTERVAL_MINUTES=0 to disable and rely solely on
// /rotate-identity.
if (INTERVAL_MINUTES > 0) {
  const intervalMs = INTERVAL_MINUTES * 60 * 1000;
  setInterval(() => {
    rotateIdentity().catch((error) => {
      console.error(`Scheduled identity rotation failed: ${error.message}`);
    });
  }, intervalMs);
  console.log(`Scheduled identity rotation every ${INTERVAL_MINUTES} minute(s)`);
} else {
  console.log('Scheduled rotation disabled (NEW_IDENTITY_INTERVAL_MINUTES=0)');
}

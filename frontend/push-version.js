// Pushes a one-shot "service.version" log to Loki on container start so this
// service's running version shows up alongside every other service in one
// Loki dashboard (filter event="service.version"). Mirrors the backend's
// CustomLoggerService push (backend/src/common/logger/logger.service.ts): a
// direct HTTP POST to /loki/api/v1/push with basic-auth taken from the
// credentials embedded in LOKI_URL. No-ops if LOKI_URL is unset (local/
// offline builds). Run fire-and-forget from the entrypoint. Trello 3D7Vh00s.
const SERVICE = process.env.SERVICE_NAME || 'canknowpy-frontend';

const lokiUrl = process.env.LOKI_URL || '';
const version = process.env.VERSION || 'unknown';
const environment = process.env.NODE_ENV || 'production';

if (!lokiUrl) {
  process.exit(0);
}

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
          service: SERVICE,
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
    signal: AbortSignal.timeout(5000),
  }).catch((error) => {
    console.error('Failed to send version to Loki:', error.message);
  });
} catch (error) {
  console.error('Error sending version to Loki:', error.message);
}

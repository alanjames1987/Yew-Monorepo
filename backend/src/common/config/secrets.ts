import { randomBytes } from 'node:crypto';

let NODE_ENV: string = '';
let SERVICE_NAME: string = '';
let HOSTNAME: string = '';
let HTTP_PORT: string = '';

let BACKEND_URL: string = '';
let FRONTEND_URL: string = '';

// ============================================================================
// Integrations Configuration
// ============================================================================

let INTEGRATIONS_ENABLED: boolean = true; // Default to true for production

// ============================================================================
// Sign-Up
// ============================================================================

// Whether anyone can sign up (an account plus their own organization) after
// first run. Off unless set to true: a homelab doesn't want strangers creating
// organizations; the hosted service turns it on. First run and invitations
// work either way. Read on every call, from CANKNOWPY_SECRETS or the environment,
// so a test can switch it.
function isSignUpAllowed(): boolean {
  let value: unknown = process.env.ALLOW_SIGNUP;
  try {
    value =
      JSON.parse(process.env.CANKNOWPY_SECRETS ?? '').ALLOW_SIGNUP ?? value;
  } catch {
    // No CANKNOWPY_SECRETS: the environment decides
  }
  return String(value ?? '').toLowerCase() === 'true';
}

// Whether model configs (embedding, summary, citation, rerank, agent) may
// point at private network addresses - a homelab's Ollama on the LAN or on
// localhost. On unless set to false: the hosted service turns it off so
// users can't reach its internal network (Trello B46wRySx, see
// common/llm/check-model-address.ts). Read on every call, like
// isSignUpAllowed(), so a test can switch it.
function isPrivateAddressAllowed(): boolean {
  let value: unknown = process.env.ALLOW_PRIVATE_ADDRESSES;
  try {
    value =
      JSON.parse(process.env.CANKNOWPY_SECRETS ?? '').ALLOW_PRIVATE_ADDRESSES ??
      value;
  } catch {
    // No CANKNOWPY_SECRETS: the environment decides
  }
  return String(value ?? '').toLowerCase() !== 'false';
}

// How many integration tasks this process's task-runner worker runs at once
// (its Hatchet worker slots - see integration/_polling/task-runner.service.ts).
// The heavy case is image-subtitle OCR (Jellyfin), which is CPU-bound, so
// keeping this low leaves CPU for co-located services (e.g. Jellyfin's own
// transcoding) and the live API. Default 10.
let TASK_RUNNER_CONCURRENCY: number = 10;

// Task-runner fairness and shared-resource limits (Epic Ur41rC5J, Phase 2 -
// Hatchet concurrency keys, enforced by the engine across all workers):
// - TASK_RUNNER_MAX_RUNS_PER_INTEGRATION: most tasks one user-integration may
//   run at once. Integrations take turns for free slots (round robin), so a
//   big backlog in one can't starve another. Default 4.
// - CRAWLER_BROWSER_SESSIONS: most crawler tasks at once, across every
//   crawler integration - must match headless-crawler's CONCURRENT
//   (browserless rejects anything beyond its queue). Default 1.
// - TASK_RUNNER_MAX_OCR_RUNS: most image-subtitle OCR tasks at once (each
//   uses ~2 x ocrThreads cores). Default 2.
// Internal worker API (Epic Ur41rC5J, Phase 3 step 4): integration workers
// call the backend through /v1/internal/worker/* for everything they used to
// read in-process (content state, known ids, integration config, OAuth
// refresh lock, sync status). WORKER_API_TOKEN is the shared secret (the API
// is disabled when unset); BACKEND_INTERNAL_URL is where a worker reaches the
// backend - defaults to this process (http://localhost:HTTP_PORT).
let WORKER_API_TOKEN: string = '';
let BACKEND_INTERNAL_URL: string = '';

// Integration worker affinity (Epic Ur41rC5J, Phase 5): which integration
// domains this worker may run, comma-separated (e.g. "crawler" for a remote
// worker that can't reach LAN-only services like Jellyfin or FTP). Empty =
// every loaded integration. Each worker advertises a Hatchet label per
// allowed domain and every task requires its domain's label, so tasks only
// land on workers that can run them.
let WORKER_INTEGRATIONS: string[] = [];
const parseDomainList = (value: unknown): string[] =>
  String(value || '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);

let TASK_RUNNER_MAX_RUNS_PER_INTEGRATION: number = 4;
let CRAWLER_BROWSER_SESSIONS: number = 1;
let TASK_RUNNER_MAX_OCR_RUNS: number = 2;

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

// The Crawler integration always renders pages through this HTTP service
// (see backend/src/integration/crawler/src/main.ts and
// plans/crawler-headless-rendering-and-proxy.md) rather than raw fetch(),
// so it can handle JS-rendered pages. No fallback - if unset, Crawler tasks
// fail (surfaced through the same retryable-error path as any other
// connection failure).
let HEADLESS_CRAWLER_URL: string = '';
let HEADLESS_CRAWLER_TOKEN: string = '';

// Base URL of the internal agent service (its own process/container -
// see Trello card uiO3yWuw for the full design history). Never reached
// by the frontend directly; only GET /v1/search/agent calls this,
// relaying its SSE response back to the caller.
let AGENT_SERVICE_URL: string = '';

// Optional. A SOCKS5/HTTP proxy URL (e.g. socks5://proxy:9050) appended
// to every headless-crawler request as a Chrome --proxy-server launch flag.
// Unset means headless-crawler renders pages directly, no proxy at all -
// this is never required just to use headless-crawler.
let HEADLESS_CRAWLER_PROXY_SERVER: string = '';

// Optional (N7LUdqgv). The proxy's on-demand rotation endpoint (e.g.
// http://proxy:8080/rotate-identity) and its Bearer token
// (CANKNOWPY_PROXY_TOKEN on the proxy). When a rendered page comes back with a
// status in HEADLESS_CRAWLER_ROTATE_ON_STATUS, the crawler asks the proxy
// for a fresh Tor identity, then the task retries. Unset URL = retry
// without rotating.
let HEADLESS_CRAWLER_PROXY_ROTATE_URL: string = '';
let HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN: string = '';

// Target-page HTTP statuses that mean "this exit IP is throttled or
// blocked": the crawler rotates the proxy identity and retries the task
// instead of saving the error page as content. Comma-separated.
let HEADLESS_CRAWLER_ROTATE_ON_STATUS: number[] = [429, 503];

function parseStatusList(value: unknown, fallback: number[]): number[] {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  return String(value)
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((code) => Number.isInteger(code) && code >= 100 && code <= 599);
}

let GOOGLE_CLIENT_ID: string = '';
let GOOGLE_CLIENT_SECRET: string = '';

let OAUTH_REDIRECT_BASE_URL: string = '';

// ============================================================================
// Database Connections
// ============================================================================

let POSTGRES_URL: string = '';
let POSTGRES_PORT: string = '';
let POSTGRES_USERNAME: string = '';
let POSTGRES_PASSWORD: string = '';
let POSTGRES_DB: string = '';
let POSTGRES_SSL: boolean = false;

let OPENSEARCH_HOST: string = '';
let OPENSEARCH_PORT: string = '';
let OPENSEARCH_USERNAME: string = '';
let OPENSEARCH_PASSWORD: string = '';
let OPENSEARCH_INDEX: string = '';

// ============================================================================
// Session Configuration
// ============================================================================

let SESSION_SECRET: string = '';
let SESSION_DOMAIN: string = '';

// ============================================================================
// CORS configuration
// ============================================================================

let CORS_ORIGINS: string = '';

// ============================================================================
// Observability Configuration
// ============================================================================

let LOGGING_ENABLED: boolean = false;
let TRACING_ENABLED: boolean = false;
let METRICS_ENABLED: boolean = false;

let LOKI_URL: string = '';

let TEMPO_URL: string = '';

// ============================================================================
// Legacy
// ============================================================================

// parse from AWS Secrets Manager
// this happens when running on AWS
try {
  const secrets = JSON.parse(process.env.CANKNOWPY_SECRETS);

  NODE_ENV = secrets.NODE_ENV;
  SERVICE_NAME = secrets.SERVICE_NAME;
  HOSTNAME = secrets.HOSTNAME;
  HTTP_PORT = secrets.HTTP_PORT;

  BACKEND_URL = secrets.BACKEND_URL;
  FRONTEND_URL = secrets.FRONTEND_URL;

  INTEGRATIONS_ENABLED = secrets.INTEGRATIONS_ENABLED?.toLowerCase() === 'true';

  {
    const parsed = Number(secrets.TASK_RUNNER_CONCURRENCY);
    TASK_RUNNER_CONCURRENCY =
      Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 10;
  }
  TASK_RUNNER_MAX_RUNS_PER_INTEGRATION = positiveInt(
    secrets.TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
    4,
  );
  CRAWLER_BROWSER_SESSIONS = positiveInt(secrets.CRAWLER_BROWSER_SESSIONS, 1);
  WORKER_API_TOKEN = secrets.WORKER_API_TOKEN || '';
  BACKEND_INTERNAL_URL = secrets.BACKEND_INTERNAL_URL || '';
  WORKER_INTEGRATIONS = parseDomainList(secrets.WORKER_INTEGRATIONS);
  TASK_RUNNER_MAX_OCR_RUNS = positiveInt(secrets.TASK_RUNNER_MAX_OCR_RUNS, 2);

  HEADLESS_CRAWLER_URL = secrets.HEADLESS_CRAWLER_URL;
  HEADLESS_CRAWLER_TOKEN = secrets.HEADLESS_CRAWLER_TOKEN;
  HEADLESS_CRAWLER_PROXY_SERVER = secrets.HEADLESS_CRAWLER_PROXY_SERVER;
  HEADLESS_CRAWLER_PROXY_ROTATE_URL =
    secrets.HEADLESS_CRAWLER_PROXY_ROTATE_URL || '';
  HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN =
    secrets.HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN || '';
  HEADLESS_CRAWLER_ROTATE_ON_STATUS = parseStatusList(
    secrets.HEADLESS_CRAWLER_ROTATE_ON_STATUS,
    [429, 503],
  );

  AGENT_SERVICE_URL = secrets.AGENT_SERVICE_URL;

  GOOGLE_CLIENT_ID = secrets.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = secrets.GOOGLE_CLIENT_SECRET;

  OAUTH_REDIRECT_BASE_URL = secrets.OAUTH_REDIRECT_BASE_URL;

  POSTGRES_URL = secrets.POSTGRES_URL;
  POSTGRES_PORT = secrets.POSTGRES_PORT;
  POSTGRES_USERNAME = secrets.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = secrets.POSTGRES_PASSWORD;
  POSTGRES_DB = secrets.POSTGRES_DB;
  POSTGRES_SSL = String(secrets.POSTGRES_SSL ?? '').toLowerCase() === 'true';

  OPENSEARCH_HOST = secrets.OPENSEARCH_HOST;
  OPENSEARCH_PORT = secrets.OPENSEARCH_PORT;
  OPENSEARCH_USERNAME = secrets.OPENSEARCH_USERNAME;
  OPENSEARCH_PASSWORD = secrets.OPENSEARCH_PASSWORD;
  OPENSEARCH_INDEX = secrets.OPENSEARCH_INDEX;

  SESSION_SECRET = secrets.SESSION_SECRET;
  SESSION_DOMAIN = secrets.SESSION_DOMAIN;

  CORS_ORIGINS = secrets.CORS_ORIGINS;

  LOGGING_ENABLED = secrets.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = secrets.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = secrets.METRICS_ENABLED?.toLowerCase() === 'true';

  LOKI_URL = secrets.LOKI_URL;

  TEMPO_URL = secrets.TEMPO_URL;
} catch (e) {
  NODE_ENV = process.env.NODE_ENV;
  SERVICE_NAME = process.env.SERVICE_NAME;
  HOSTNAME = process.env.HOSTNAME;
  HTTP_PORT = process.env.HTTP_PORT;

  BACKEND_URL = process.env.BACKEND_URL;
  FRONTEND_URL = process.env.FRONTEND_URL;

  INTEGRATIONS_ENABLED =
    process.env.INTEGRATIONS_ENABLED?.toLowerCase() !== 'false';

  {
    const parsed = Number(process.env.TASK_RUNNER_CONCURRENCY);
    TASK_RUNNER_CONCURRENCY =
      Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 10;
  }
  TASK_RUNNER_MAX_RUNS_PER_INTEGRATION = positiveInt(
    process.env.TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
    4,
  );
  CRAWLER_BROWSER_SESSIONS = positiveInt(
    process.env.CRAWLER_BROWSER_SESSIONS,
    1,
  );
  WORKER_API_TOKEN = process.env.WORKER_API_TOKEN || '';
  BACKEND_INTERNAL_URL = process.env.BACKEND_INTERNAL_URL || '';
  WORKER_INTEGRATIONS = parseDomainList(process.env.WORKER_INTEGRATIONS);
  TASK_RUNNER_MAX_OCR_RUNS = positiveInt(
    process.env.TASK_RUNNER_MAX_OCR_RUNS,
    2,
  );

  HEADLESS_CRAWLER_URL = process.env.HEADLESS_CRAWLER_URL;
  HEADLESS_CRAWLER_TOKEN = process.env.HEADLESS_CRAWLER_TOKEN;
  HEADLESS_CRAWLER_PROXY_SERVER = process.env.HEADLESS_CRAWLER_PROXY_SERVER;
  HEADLESS_CRAWLER_PROXY_ROTATE_URL =
    process.env.HEADLESS_CRAWLER_PROXY_ROTATE_URL || '';
  HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN =
    process.env.HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN || '';
  HEADLESS_CRAWLER_ROTATE_ON_STATUS = parseStatusList(
    process.env.HEADLESS_CRAWLER_ROTATE_ON_STATUS,
    [429, 503],
  );

  AGENT_SERVICE_URL = process.env.AGENT_SERVICE_URL;

  GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

  OAUTH_REDIRECT_BASE_URL = process.env.OAUTH_REDIRECT_BASE_URL;

  POSTGRES_URL = process.env.POSTGRES_URL;
  POSTGRES_PORT = process.env.POSTGRES_PORT;
  POSTGRES_USERNAME = process.env.POSTGRES_USERNAME;
  POSTGRES_PASSWORD = process.env.POSTGRES_PASSWORD;
  POSTGRES_DB = process.env.POSTGRES_DB;
  POSTGRES_SSL = process.env.POSTGRES_SSL?.toLowerCase() === 'true';

  OPENSEARCH_HOST = process.env.OPENSEARCH_HOST;
  OPENSEARCH_PORT = process.env.OPENSEARCH_PORT;
  OPENSEARCH_USERNAME = process.env.OPENSEARCH_USERNAME;
  OPENSEARCH_PASSWORD = process.env.OPENSEARCH_PASSWORD;
  OPENSEARCH_INDEX = process.env.OPENSEARCH_INDEX;

  SESSION_SECRET = process.env.SESSION_SECRET;
  SESSION_DOMAIN = process.env.SESSION_DOMAIN;

  CORS_ORIGINS = process.env.CORS_ORIGINS;

  LOGGING_ENABLED = process.env.LOGGING_ENABLED?.toLowerCase() === 'true';
  TRACING_ENABLED = process.env.TRACING_ENABLED?.toLowerCase() === 'true';
  METRICS_ENABLED = process.env.METRICS_ENABLED?.toLowerCase() === 'true';

  LOKI_URL = process.env.LOKI_URL;

  TEMPO_URL = process.env.TEMPO_URL;
}

// What this process runs (Epic Ur41rC5J, Phase 4). One image, three ways:
//   unset         - everything in one container (the default; a homelab
//                   user deploys just this)
//   'api'         - HTTP API + scheduling + result ingest; runs no
//                   integration code
//   'integration' - only the integration task worker: no HTTP server, no
//                   database/OpenSearch connections; reaches backend
//                   data solely through the internal worker API
// Read from the process environment (deployment shape, not a secret).
export type Purpose = '' | 'api' | 'integration';
const PURPOSE_VALUES: Purpose[] = ['', 'api', 'integration'];
const rawPurpose = (process.env.PURPOSE || '').trim().toLowerCase();
if (!PURPOSE_VALUES.includes(rawPurpose as Purpose)) {
  throw new Error(
    `Invalid PURPOSE "${process.env.PURPOSE}" - expected "api", "integration" or unset`,
  );
}
const PURPOSE = rawPurpose as Purpose;

// Single-container mode needs no setup: the API and the worker share this
// process, so a random per-boot token secures their localhost calls. Split
// deployments must set WORKER_API_TOKEN on both containers.
if (!WORKER_API_TOKEN && PURPOSE === '') {
  WORKER_API_TOKEN = randomBytes(32).toString('hex');
}

export {
  isSignUpAllowed,
  isPrivateAddressAllowed,
  NODE_ENV,
  SERVICE_NAME,
  HOSTNAME,
  HTTP_PORT,
  BACKEND_URL,
  FRONTEND_URL,
  INTEGRATIONS_ENABLED,
  TASK_RUNNER_CONCURRENCY,
  TASK_RUNNER_MAX_RUNS_PER_INTEGRATION,
  CRAWLER_BROWSER_SESSIONS,
  WORKER_API_TOKEN,
  BACKEND_INTERNAL_URL,
  WORKER_INTEGRATIONS,
  PURPOSE,
  TASK_RUNNER_MAX_OCR_RUNS,
  HEADLESS_CRAWLER_URL,
  AGENT_SERVICE_URL,
  HEADLESS_CRAWLER_TOKEN,
  HEADLESS_CRAWLER_PROXY_SERVER,
  HEADLESS_CRAWLER_PROXY_ROTATE_URL,
  HEADLESS_CRAWLER_PROXY_ROTATE_TOKEN,
  HEADLESS_CRAWLER_ROTATE_ON_STATUS,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  OAUTH_REDIRECT_BASE_URL,
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  POSTGRES_SSL,
  OPENSEARCH_HOST,
  OPENSEARCH_PORT,
  OPENSEARCH_USERNAME,
  OPENSEARCH_PASSWORD,
  OPENSEARCH_INDEX,
  SESSION_SECRET,
  SESSION_DOMAIN,
  CORS_ORIGINS,
  LOGGING_ENABLED,
  TRACING_ENABLED,
  METRICS_ENABLED,
  LOKI_URL,
  TEMPO_URL,
};

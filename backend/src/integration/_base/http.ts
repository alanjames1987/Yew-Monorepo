const REQUEST_TIMEOUT_MS = 2 * 60 * 1000;
// Larger than any file we read, but a server can't fill the worker's memory
export const MAX_RESPONSE_BYTES = 256 * 1024 * 1024;
// Statuses whose response can't have a body
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export type QueryParameters = Record<string, string | number | undefined>;

/**
 * A response that isn't a success. It has the fields the poller reads: it
 * retries 429, 503 and 504 (after `retry-after`) and anything `retryable`,
 * and asks the user to sign in again after a 401 or `invalid_grant`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly response: {
    status: number;
    data: { error?: unknown; [key: string]: unknown };
    headers: Record<string, string>;
  };

  constructor(
    service: string,
    status: number,
    headers: Record<string, string>,
    body: string,
    retryable: boolean,
  ) {
    super(`${service} answered ${status}: ${body.slice(0, 300)}`);
    this.status = status;
    this.retryable = retryable;
    this.response = { status, data: parseObject(body), headers };
  }
}

/** Something that answers a request, or throws an ApiError. */
export interface ApiRequester {
  request(url: string, init?: RequestInit): Promise<Response>;
}

/** A service that's called with the same headers every time. */
export class ApiClient implements ApiRequester {
  private readonly service: string;
  readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    service: string,
    baseUrl: string,
    headers: Record<string, string>,
  ) {
    this.service = service;
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.headers = headers;
  }

  /** `path` is added to the base URL, which can have a path of its own. */
  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await sendRequest(this.service, this.baseUrl + path, {
      ...init,
      headers: { ...this.headers, ...(init.headers as object) },
    });
    if (!response.ok) {
      throw await toApiError(this.service, response);
    }
    return response;
  }

  getJson<T>(path: string, query?: QueryParameters): Promise<T> {
    return getJson(this, path, query);
  }
}

export async function getJson<T>(
  requester: ApiRequester,
  url: string,
  query: QueryParameters = {},
): Promise<T> {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      parameters.set(key, String(value));
    }
  }
  const search = parameters.toString();
  const response = await requester.request(search ? `${url}?${search}` : url);
  return (await response.json()) as T;
}

/**
 * fetch() with a timeout, and a body that fails once it's larger than
 * maxBytes. No answer at all is worth trying again.
 */
export async function sendRequest(
  service: string,
  url: string,
  init: RequestInit,
  maxBytes = MAX_RESPONSE_BYTES,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...init,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw Object.assign(new Error(`${service} can't be reached: ${reason}`), {
      retryable: true,
    });
  }
  return limitBody(service, response, maxBytes);
}

function limitBody(
  service: string,
  response: Response,
  maxBytes: number,
): Response {
  const tooLarge = () => {
    return new Error(`${service} sent more than ${maxBytes} bytes`);
  };
  if (Number(response.headers.get('content-length')) > maxBytes) {
    void response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body || NULL_BODY_STATUSES.has(response.status)) {
    return response;
  }

  let received = 0;
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBytes) {
          controller.error(tooLarge());
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  const limited = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
  Object.defineProperty(limited, 'url', { value: response.url });
  return limited;
}

/** `nas.local:8000/` becomes `http://nas.local:8000`. */
export function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export async function toApiError(
  service: string,
  response: Response,
): Promise<ApiError> {
  const body = await response.text();
  const waitSeconds = rateLimitWait(response);
  const headers = Object.fromEntries(response.headers);
  if (waitSeconds !== null && !headers['retry-after']) {
    headers['retry-after'] = String(waitSeconds);
  }
  // Google and GitHub report some rate limits as 403
  const isRateLimited =
    response.status === 403 &&
    (waitSeconds !== null || /rate ?limit/i.test(body));
  return new ApiError(
    service,
    response.status,
    headers,
    body,
    response.status >= 500 || isRateLimited,
  );
}

/** Seconds until a used-up rate limit resets, or null when it isn't one. */
function rateLimitWait(response: Response): number | null {
  const header = (name: string) => {
    return (
      response.headers.get(`x-ratelimit-${name}`) ??
      response.headers.get(`ratelimit-${name}`)
    );
  };
  if (![403, 429].includes(response.status) || header('remaining') !== '0') {
    return null;
  }
  const resetAt = Number(header('reset')) * 1000;
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
}

function parseObject(body: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

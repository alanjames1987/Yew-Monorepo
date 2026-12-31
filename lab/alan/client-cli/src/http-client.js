const { CliError } = require("./errors");

function buildUrl(baseUrl, apiPath, query) {
  const url = new URL(
    apiPath.replace(/^\//, ""),
    `${baseUrl.replace(/\/*$/, "")}/`,
  );

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;

      // class-validator's @IsArray() expects repeated keys (?k=a&k=b), not a
      // single comma-joined value - so arrays are appended item by item.
      if (Array.isArray(value)) {
        for (const item of value) url.searchParams.append(key, item);
      } else {
        url.searchParams.set(key, value);
      }
    }
  }

  // Every request runs in one organization (Trello ejNdM3Ei). Someone in
  // only one needs nothing; someone in more names theirs with
  // CANKNOWPY_ORGANIZATION_ID.
  if (process.env.CANKNOWPY_ORGANIZATION_ID && !url.searchParams.has("organizationId")) {
    url.searchParams.set("organizationId", process.env.CANKNOWPY_ORGANIZATION_ID);
  }

  return url.toString();
}

// Pulls just the "name=value" pair out of a Set-Cookie header, discarding
// attributes like Path/HttpOnly/Max-Age that aren't needed for replaying it.
function extractCookie(res) {
  if (typeof res.headers.getSetCookie === "function") {
    const cookies = res.headers.getSetCookie();
    if (cookies && cookies.length > 0) return cookies[0].split(";")[0];
    return undefined;
  }

  const raw = res.headers.get("set-cookie");
  return raw ? raw.split(";")[0] : undefined;
}

// Shared by every request* helper below - does the actual fetch and nothing
// else, so each helper only has to decide how to interpret the body/errors.
async function sendRaw({ url, method = "GET", path, body, cookie, query, redirect }) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;

  try {
    return await fetch(buildUrl(url, path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: redirect || "follow",
    });
  } catch (error) {
    throw new CliError(`Could not reach ${url}: ${error.message}`);
  }
}

function errorMessageFrom(res, data) {
  const message = (data && (data.message || data.error)) || res.statusText;
  return Array.isArray(message) ? message.join(", ") : message;
}

// JSON in, JSON out - what nearly every /v1/* endpoint speaks.
async function request({ url, method = "GET", path, body, cookie, query }) {
  const res = await sendRaw({ url, method, path, body, cookie, query });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch (error) {
    data = text;
  }

  if (!res.ok) {
    throw new CliError(
      `${method} ${path} failed (${res.status}): ${errorMessageFrom(res, data)}`,
    );
  }

  return { data, cookie: extractCookie(res), status: res.status };
}

// Plain-text bodies (/metrics' Prometheus text format) -
// skips the JSON parse attempt entirely.
async function requestText({ url, method = "GET", path, cookie, query }) {
  const res = await sendRaw({ url, method, path, cookie, query });
  const text = await res.text();

  if (!res.ok) {
    throw new CliError(`${method} ${path} failed (${res.status}): ${text || res.statusText}`);
  }

  return { text, status: res.status };
}

// Binary bodies (integration icons) - returns a Buffer plus the declared
// content type so the caller can write it straight to disk.
async function requestBinary({ url, method = "GET", path, cookie, query }) {
  const res = await sendRaw({ url, method, path, cookie, query });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new CliError(`${method} ${path} failed (${res.status}): ${text || res.statusText}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType: res.headers.get("content-type"), status: res.status };
}

// For endpoints that respond with a 3xx redirect meant for a browser (OAuth
// authorize URLs) rather than something to follow programmatically - reads
// the Location header instead of chasing it.
async function requestRedirectLocation({ url, method = "GET", path, cookie, query }) {
  const res = await sendRaw({ url, method, path, cookie, query, redirect: "manual" });

  const location = res.headers.get("location");
  if (!location) {
    const text = await res.text().catch(() => "");
    throw new CliError(
      `${method} ${path} did not return a redirect (status ${res.status}): ${text || res.statusText}`,
    );
  }

  return { location, status: res.status };
}

module.exports = { request, requestText, requestBinary, requestRedirectLocation };

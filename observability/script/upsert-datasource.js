const fs = require("fs");
const path = require("path");

require("dotenv").config({ quiet: true });

// Datasource-type-specific credentials are centralized here so the script can
// inject the right auth values without hard-coding behavior in the flow below.
const CREDENTIALS_BY_TYPE = {
  elasticsearch: {
    username: process.env.ELASTICSEARCH_USERNAME,
    password: process.env.ELASTICSEARCH_PASSWORD,
  },
  loki: {
    username: process.env.LOKI_USERNAME,
    password: process.env.LOKI_PASSWORD,
  },
  prometheus: {
    username: process.env.PROMETHEUS_USERNAME,
    password: process.env.PROMETHEUS_PASSWORD,
  },
  "grafana-postgresql-datasource": {
    username: process.env.POSTGRES_USERNAME,
    password: process.env.POSTGRES_PASSWORD,
  },
};

// Each datasource file's "url" is filled from .env, like its credentials, so
// the committed JSON never names a real host.
const URL_BY_TYPE = {
  elasticsearch: process.env.ELASTICSEARCH_URL,
  loki: process.env.LOKI_URL,
  prometheus: process.env.PROMETHEUS_URL,
  "grafana-postgresql-datasource": process.env.POSTGRES_URL,
};

/**
 * Perform an HTTP request and parse the response body when possible.
 *
 * Grafana may return either JSON or plain text errors, so this helper normalizes
 * the result into a consistent shape.
 *
 * @param {string} url - Request URL.
 * @param {RequestInit} options - Fetch options.
 * @returns {Promise<{response: Response, body: any}>} Response and parsed body.
 */
const requestJson = async (url, options) => {
  const response = await fetch(url, options);
  const text = await response.text();

  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  return { response, body };
};

/**
 * Main entry point for the datasource upsert flow.
 *
 * Steps:
 * 1. Read the datasource JSON file.
 * 2. Inject any type-specific credentials from env vars.
 * 3. Try to create the datasource.
 * 4. If it already exists, update it by UID.
 *
 * @returns {Promise<void>}
 */
const main = async () => {
  const argv = process.argv.slice(2);

  const directFileArg = argv.find((arg) => arg.startsWith("--file="));

  const fileIndex = argv.indexOf("--file");

  let fileArg = directFileArg
    ? directFileArg.slice("--file=".length)
    : fileIndex !== -1
      ? argv[fileIndex + 1]
      : null;

  if (!fileArg) {
    throw new Error("Missing required flag: --file");
  }

  // append the path to the real source
  fileArg = '../grafana/data-source/' + fileArg.replace('.json', '') + '.json';

  const GRAFANA_URL = process.env.GRAFANA_URL;
  const GRAFANA_API_KEY = process.env.GRAFANA_API_KEY;

  if (!GRAFANA_URL || !GRAFANA_API_KEY) {
    throw new Error("Missing GRAFANA_URL or GRAFANA_API_KEY in environment");
  }

  const filePath = path.resolve(fileArg);
  const raw = fs.readFileSync(filePath, "utf8");
  const source = JSON.parse(raw);

  if (!source.type) {
    throw new Error(`Datasource file is missing "type": ${filePath}`);
  }

  if (!source.uid) {
    throw new Error(`Datasource file is missing "uid": ${filePath}`);
  }

  const credentials = CREDENTIALS_BY_TYPE[source.type];
  let payload = source;

  if (source.url === "FILL_IN_WITH_ENV") {
    const url = URL_BY_TYPE[source.type];
    if (!url) {
      throw new Error(`Missing URL for type "${source.type}" in .env`);
    }
    payload = { ...payload, url };
  }

  if (credentials) {
    for (const [key, value] of Object.entries(credentials)) {
      if (!value) {
        throw new Error(`Missing credential for type "${source.type}": ${key}`);
      }
    }

    if (
      source.type === "elasticsearch" ||
      source.type === "loki" ||
      source.type === "prometheus"
    ) {
      payload = {
        ...payload,
        basicAuthUser: credentials.username,
        secureJsonData: {
          basicAuthPassword: credentials.password,
        },
      };
    }

    if (source.type === "grafana-postgresql-datasource") {
      payload = {
        ...payload,
        user: credentials.username,
        secureJsonData: {
          password: credentials.password,
        },
      };
    }
  }

  // console.log(payload)

  // return

  const headers = {
    Authorization: `Bearer ${GRAFANA_API_KEY}`,
    "Content-Type": "application/json",
  };

  const createResult = await requestJson(`${GRAFANA_URL}/api/datasources`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (createResult.response.ok) {
    console.log(
      JSON.stringify(
        { action: "created", datasource: createResult.body },
        null,
        2,
      ),
    );
    return;
  }

  const errorText =
    typeof createResult.body === "string"
      ? createResult.body
      : JSON.stringify(createResult.body || {});

  const isAlreadyExists =
    createResult.response.status === 409 || /already exists/i.test(errorText);

  if (!isAlreadyExists) {
    throw new Error(
      `Create failed (${createResult.response.status}): ${errorText}`,
    );
  }

  const updateResult = await requestJson(
    `${GRAFANA_URL}/api/datasources/uid/${encodeURIComponent(payload.uid)}`,
    {
      method: "PUT",
      headers,
      body: JSON.stringify(payload),
    },
  );

  if (!updateResult.response.ok) {
    const updateErrorText =
      typeof updateResult.body === "string"
        ? updateResult.body
        : JSON.stringify(updateResult.body || {});
    throw new Error(
      `Update failed (${updateResult.response.status}): ${updateErrorText}`,
    );
  }

  console.log(
    JSON.stringify(
      { action: "updated", datasource: updateResult.body },
      null,
      2,
    ),
  );
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

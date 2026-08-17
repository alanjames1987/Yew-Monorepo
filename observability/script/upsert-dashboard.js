const fs = require("fs");
const path = require("path");

require("dotenv").config({ quiet: true });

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
 * Main entry point for the dashboard upsert flow.
 *
 * Steps:
 * 1. Read the dashboard JSON file.
 * 2. Search Grafana for an existing dashboard with the same title.
 * 3. Create the dashboard when none exists.
 * 4. Update the dashboard when Grafana already has one with that title.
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

  fileArg = `../grafana/dashboard/${fileArg.replace(".json", "")}.json`;

  const GRAFANA_URL = process.env.GRAFANA_URL;
  const GRAFANA_API_KEY = process.env.GRAFANA_API_KEY;

  if (!GRAFANA_URL || !GRAFANA_API_KEY) {
    throw new Error("Missing GRAFANA_URL or GRAFANA_API_KEY in environment");
  }

  const filePath = path.resolve(fileArg);
  const raw = fs.readFileSync(filePath, "utf8");
  const dashboard = JSON.parse(raw);

  if (!dashboard.title) {
    throw new Error(`Dashboard file is missing "title": ${filePath}`);
  }

  const headers = {
    Authorization: `Bearer ${GRAFANA_API_KEY}`,
    "Content-Type": "application/json",
  };

  const searchResult = await requestJson(
    `${GRAFANA_URL}/api/search?type=dash-db&query=${encodeURIComponent(dashboard.title)}`,
    {
      method: "GET",
      headers,
    },
  );

  if (!searchResult.response.ok) {
    throw new Error(
      `Dashboard search failed (${searchResult.response.status}): ${typeof searchResult.body === "string" ? searchResult.body : JSON.stringify(searchResult.body || {})}`,
    );
  }

  const existingDashboard = Array.isArray(searchResult.body)
    ? searchResult.body.find((item) => item.title === dashboard.title)
    : null;

  let dashboardPayload = {
    ...dashboard,
    id: null,
  };

  let overwrite = false;

  if (existingDashboard) {
    dashboardPayload = {
      ...dashboard,
      id: existingDashboard.id,
      uid: existingDashboard.uid,
    };
    overwrite = true;
  }

  const saveResult = await requestJson(`${GRAFANA_URL}/api/dashboards/db`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      dashboard: dashboardPayload,
      overwrite,
    }),
  });

  if (!saveResult.response.ok) {
    throw new Error(
      `${existingDashboard ? "Update" : "Create"} failed (${saveResult.response.status}): ${typeof saveResult.body === "string" ? saveResult.body : JSON.stringify(saveResult.body || {})}`,
    );
  }

  console.log(
    JSON.stringify(
      {
        action: existingDashboard ? "updated" : "created",
        dashboard: saveResult.body,
      },
      null,
      2,
    ),
  );
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

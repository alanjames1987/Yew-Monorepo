const fs = require("fs");
const path = require("path");

// lab/alan/client-cli/src -> client-cli -> alan -> lab -> repo root
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

// Reads an integration's manifest.json from the local monorepo checkout so
// user-integration-create-one can prompt for the right credential fields.
// Assumes the checkout running this CLI matches the remote server's
// integration set - a reasonable assumption for a dev tool.
function loadManifest(domain) {
  const manifestPath = path.join(
    REPO_ROOT,
    "backend",
    "src",
    "integration",
    domain,
    "manifest.json",
  );

  if (!fs.existsSync(manifestPath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

module.exports = { loadManifest, REPO_ROOT };

const fs = require("fs");
const path = require("path");

// Lives at the project root (lab/alan/client-cli/session.json), gitignored.
const SESSION_FILE = path.join(__dirname, "..", "session.json");

function normalizeUrl(url) {
  return url.replace(/\/+$/, "");
}

function loadAll() {
  if (!fs.existsSync(SESSION_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
  } catch (error) {
    return {};
  }
}

function saveAll(sessions) {
  fs.writeFileSync(SESSION_FILE, JSON.stringify(sessions, null, 2) + "\n");
}

function listUrls() {
  return Object.keys(loadAll());
}

function getSession(url) {
  return loadAll()[normalizeUrl(url)];
}

function setSession(url, data) {
  const sessions = loadAll();
  sessions[normalizeUrl(url)] = data;
  saveAll(sessions);
}

module.exports = {
  SESSION_FILE,
  normalizeUrl,
  listUrls,
  getSession,
  setSession,
};

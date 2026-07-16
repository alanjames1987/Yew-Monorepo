#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const opensubtitles = require("subtitler");

const DATA_DIR = path.join(__dirname, "data");
const DEFAULT_EPISODES = "1-24";
const SEARCH_DELAY_MS = 400;

function parseArgs(argv) {
  const args = {
    mode: "search",
    lang: process.env.LANG_CODE || "eng",
    limit: null,
    seasons: null,
    episodes: null,
    query: [],
  };

  let rest = argv;
  if (argv[0] === "show") {
    args.mode = "show";
    rest = argv.slice(1);
  }

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === "--lang") {
      args.lang = rest[++i];
    } else if (token === "-n" || token === "--limit") {
      args.limit = Number(rest[++i]);
    } else if (token === "--seasons") {
      args.seasons = rest[++i];
    } else if (token === "--episodes") {
      args.episodes = rest[++i];
    } else {
      args.query.push(token);
    }
  }

  args.query = args.query.join(" ");
  args.limit = args.limit == null ? (args.mode === "show" ? 1 : 5) : args.limit;

  return args;
}

function printUsage() {
  console.log(
    [
      "Usage:",
      "  node index.js <search text> [--lang eng] [-n 5]",
      "  node index.js show <imdb id> [--lang eng] [-n 1] [--seasons 1-3] [--episodes 1-24]",
      "",
      "Examples:",
      '  node index.js "Ice Age" --lang eng -n 10',
      "  node index.js show tt0903747 --seasons 1-2 --episodes 1-13",
    ].join("\n"),
  );
}

// "1", "1-24", and "1,3,5-7" all parse to an array of numbers.
function parseRange(input, fallback) {
  if (!input) return fallback;

  const numbers = new Set();
  for (const part of input.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const rangeMatch = trimmed.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      for (let i = Number(rangeMatch[1]); i <= Number(rangeMatch[2]); i++) numbers.add(i);
    } else {
      numbers.add(Number(trimmed));
    }
  }

  return Array.from(numbers).sort((a, b) => a - b);
}

// Accepts "903747" or "tt0903747" and returns the zero-padded 7-digit form
// OpenSubtitles expects, or null if it doesn't look like an IMDb id.
function normalizeImdbId(raw) {
  const digitsOnly = raw.replace(/^tt/i, "");
  if (!/^\d+$/.test(digitsOnly)) return null;
  return digitsOnly.padStart(7, "0");
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The library's downloader always writes into process.cwd(), so we point the
// process at `dir` for the duration of the download and restore it after.
function downloadInto(dir, results, limit) {
  return new Promise((resolve) => {
    const originalCwd = process.cwd();
    process.chdir(dir);
    opensubtitles.downloader.download(results, limit, null, () => {
      process.chdir(originalCwd);
      resolve();
    });
  });
}

function bindDownloadLogging() {
  opensubtitles.downloader.on("downloading", (data) => {
    console.log(`  downloading -> ${data.file}`);
  });
  opensubtitles.downloader.on("downloaded", (data) => {
    console.log(`  saved      -> ${data.file}`);
  });
}

async function runSearchMode({ query, lang, limit }) {
  console.log("Logging in to OpenSubtitles...");
  const token = await opensubtitles.api.login();

  console.log(`Searching for "${query}" (lang: ${lang})...`);
  const results = await opensubtitles.api.searchForTitle(token, lang, query);

  if (!results.length) {
    console.log("No subtitles found.");
    await opensubtitles.api.logout(token);
    return;
  }

  const downloadCount = Math.min(limit, results.length);
  console.log(`Found ${results.length} subtitle(s), downloading ${downloadCount} into ${DATA_DIR}`);

  bindDownloadLogging();
  await downloadInto(DATA_DIR, results, downloadCount);
  await opensubtitles.api.logout(token);

  console.log("Done.");
}

// SearchSubtitles ignores season/episode when a free-text `query` is also
// present, so per-episode results require searching by `imdbid` (zero-padded
// to 7 digits) + season + episode - there's no reliable way to do this from
// a show name alone, hence taking the IMDb id directly as input.
async function runShowMode({ imdbId, lang, perEpisodeLimit, seasons, episodes }) {
  const normalizedId = normalizeImdbId(imdbId);
  if (!normalizedId) {
    console.log(`"${imdbId}" doesn't look like an IMDb id. Expected digits, optionally prefixed with "tt" (e.g. tt0903747).`);
    process.exitCode = 1;
    return;
  }

  console.log("Logging in to OpenSubtitles...");
  const token = await opensubtitles.api.login();

  console.log(`Using IMDb id ${normalizedId}, seasons [${seasons.join(",")}], episodes [${episodes.join(",")}]`);

  bindDownloadLogging();

  const showDir = path.join(DATA_DIR, normalizedId);
  let totalDownloaded = 0;
  let totalMissing = 0;

  for (const season of seasons) {
    const seasonResults = [];

    for (const episode of episodes) {
      const results = await opensubtitles.api.search(token, lang, {
        imdbid: normalizedId,
        season,
        episode,
      });

      if (results.length) {
        results.sort((a, b) => Number(b.SubDownloadsCnt || 0) - Number(a.SubDownloadsCnt || 0));
        seasonResults.push(...results.slice(0, perEpisodeLimit));
        console.log(`  S${pad2(season)}E${pad2(episode)}: found ${results.length}`);
      } else {
        totalMissing++;
      }

      await delay(SEARCH_DELAY_MS);
    }

    if (!seasonResults.length) continue;

    const seasonDir = path.join(showDir, `Season ${pad2(season)}`);
    fs.mkdirSync(seasonDir, { recursive: true });
    const seasonCount = seasonResults.length;
    console.log(`Downloading ${seasonCount} subtitle(s) for Season ${season} into ${seasonDir}`);
    // download() mutates seasonResults in place (shift), so seasonCount must
    // be captured beforehand.
    await downloadInto(seasonDir, seasonResults, seasonCount);
    totalDownloaded += seasonCount;
  }

  await opensubtitles.api.logout(token);
  console.log(`Done. Downloaded ${totalDownloaded} subtitle(s). ${totalMissing} episode(s) had no match in "${lang}".`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.query) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (args.mode === "show") {
    await runShowMode({
      imdbId: args.query,
      lang: args.lang,
      perEpisodeLimit: args.limit,
      seasons: parseRange(args.seasons, [1]),
      episodes: parseRange(args.episodes, parseRange(DEFAULT_EPISODES)),
    });
    return;
  }

  await runSearchMode({ query: args.query, lang: args.lang, limit: args.limit });
}

main().catch((error) => {
  console.error(error && error.message ? error.message : error);
  process.exitCode = 1;
});

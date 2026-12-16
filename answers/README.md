# Answers

The public page at answers.yewsearch.com: ask anything about Yew Search,
answered from Yew Search's own docs.

It's a small SvelteKit app in front of the normal Yew Search API. The server holds
the API key of one Yew Search account (`answers@yewsearch.com`), whose only source
is a Crawler integration over docs.yewsearch.com. Visitors never log in, and
the key, the account and the config ids stay on the server (see
`.env.example`).

## Routes

| Route | Calls |
|---|---|
| `GET /api/search/results?q=` | `POST /v1/search-query` with the fixed sources and configs, then `GET /v1/search/results` |
| `GET /api/search/results?searchQueryId=&page=` | `GET /v1/search/results` (paging, shared links) |
| `GET /api/search/rag?searchQueryId=` | `GET /v1/search/rag`, streamed through |
| `GET /api/search/agent?searchQueryId=` | `GET /v1/search/agent`, streamed through |

Results are trimmed to title, URL and snippet before they reach the browser.
Every call forwards the visitor's address in `X-Forwarded-For`, so the
backend records it on each search (`search_query.ip_address`) instead of
this server's address.
Every question becomes a saved search in the answers account, so its search
history is a record of what people ask.

## Limits

The backend only sees this server, so per-visitor rate limits live here
(`src/hooks.server.ts`, in memory, which suits one container). Summaries and
agent answers call a model, so they're limited tighter, and the agent has a
daily cap across all visitors. See `.env.example` for the settings.

## Run It

```bash
cp .env.example .env   # fill in the key and ids
npm install
npm run dev
```

For production, build the image from `Dockerfile` in this directory. It runs
the SvelteKit Node server (`node build`) on port 3000.

The UI components (`src/lib/components`) are copied from `frontend/`, not
shared, to keep the two builds independent.

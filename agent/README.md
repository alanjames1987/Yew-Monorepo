# agent

The optional agent add-on. For questions one search can't answer, the agent
runs its own searches over your data with different wording, reads the most
promising results, and writes an answer that cites them. You can watch each
step it takes as it works.

It's a small, separate Node service. Canknowpy works without it: search and
summaries don't need it, and the agent only works once the backend knows
where to find it. Installing it is covered in the
[agent add-on docs](https://docs.canknowpy.com/homelab/add-ons/agent).

## How a run works

1. Someone opens the **Agent** tab on a search. The frontend calls
   `GET /v1/search/agent` on the backend.
2. The backend sends one bootstrap request to this service's `POST /run`:
   the question, the agent config (provider, model, prompt, step limit),
   the optional citation config, the search's filters, and the
   credential of the person asking (their session cookie or API key).
3. The agent connects back to the backend's MCP server (`MCP_SERVER_URL`)
   with that same credential, so it can only search and read what that
   person can.
4. It runs a loop with the model: the model calls MCP tools (search, read
   a result), reads what comes back, and decides what to do next, until it
   answers or hits the config's step limit.
5. Every step is streamed back as server-sent events, and the backend
   relays them to the frontend.
6. If there's a citation config, the agent scores the sources it read
   against its final answer and lists the ones that support it.

A watchdog ends the run if nothing happens for `WATCHDOG_TIMEOUT_MS`, so a
stuck model or MCP call can't hang the stream.

## Endpoints

| Route | What it does |
|---|---|
| `GET /health` | `{"status":"ok"}` |
| `POST /run` | Takes a bootstrap request and streams the run as `text/event-stream`. A malformed request gets a plain JSON 400 before the stream opens. |

Each event is a JSON object with a `type`:

| Type | Meaning |
|---|---|
| `thought` | What the agent is thinking at this step |
| `action` | A short description of the tool call it's about to make |
| `query` | The exact tool name and arguments |
| `completion` | Always the last event: the outcome (`answered`, `max_steps_exceeded` or `error`), the answer, the steps used and the cited sources |

The full shapes are in `src/types.ts`.

## Models

The agent runs on whichever provider the agent config names: `openai`,
`anthropic`, `ollama`, `google-genai` or `mistralai`. Citations use a
rerank endpoint: `infinity`, `cohere`, `jina` or `voyage`. Both come from
the person's own configs in Canknowpy; nothing is built in.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MCP_SERVER_URL` | (required) | The backend's MCP endpoint, e.g. `http://canknowpy-backend:8443/mcp`. The service won't start without it. |
| `HTTP_PORT` | `8600` | Port for `/health` and `/run`. |
| `WATCHDOG_TIMEOUT_MS` | `60000` | How long a run can go without progress before it ends with an error. |
| `LOKI_URL` | (unset) | If set, the agent logs its version to Loki on startup. |
| `VERSION` | `unknown` | The version it reports. The Docker image sets this. |

The backend finds the agent through its own `AGENT_SERVICE_URL`. With it
unset, the agent page in Canknowpy shows how to install the add-on.

## Run it

```bash
pnpm install
MCP_SERVER_URL=http://localhost:8443/mcp pnpm run start:dev
```

To test a run without the backend's agent route, the CLI sends a bootstrap
request straight to a running agent:

```bash
AGENT_CLI_COOKIE='<a session cookie>' pnpm run cli -- --query "When did I last renew my domain?" --agent-config ./agent-config.json
```

`AGENT_CLI_TARGET_URL` points it at an agent other than `localhost:8600`.

## No shared code

The agent imports nothing from the backend. It only talks to Canknowpy over the
network: the bootstrap request, MCP and the event stream. The few things
both sides need, the bootstrap and event types (`src/types.ts`) and the
rerank call (`src/rerank.ts`), are duplicated on purpose and kept in sync by
hand.

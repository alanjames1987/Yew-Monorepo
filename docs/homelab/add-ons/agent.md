---
title: Agent
sidebar_label: Agent
---

# Agent

**Objective:** add the agent to a running homelab install and get your first
agent answer.

**Done when:** a search shows an agent answer that cites your own results.

## What the agent does

A normal search returns a list of results, plus a summary if you have a
summary config. The agent goes further. It takes your question, runs its own
searches over your data (as many as it needs, with different wording each
time), reads the results it finds most promising, and writes an answer that
cites them.

Use it for questions a single search can't answer, like "When did I last talk
to the landlord about the lease, and what did we agree?", where the answer is
spread across several emails.

## What it costs

- **One small container.** The agent uses about 30 MB of memory.
- **Model usage.** The agent calls the model in your agent config several
  times per question: about one call per step, up to the config's step limit.
  With a hosted provider (Anthropic, OpenAI and others), that's billed to your
  API key. With a local model, it costs nothing but takes longer.

## Before you start

You need a working [homelab install](/homelab/getting-started/server-deployment) and an API key for a
chat model provider, or a local model server such as Ollama.

## 1. Start the agent

The agent ships as its own compose file, `agent.yaml`, next to
`docker-compose.yaml`. Start it by adding a second `-f`:

```bash
docker compose -f docker-compose.yaml -f agent.yaml up -d
```

This starts the `agent` container and restarts the backend with
`AGENT_SERVICE_URL` set, which is what tells the backend the agent is
installed.

:::warning Keep both files on every command
From now on, pass both `-f` flags to every command, including `pull`, `logs`
and `down`. Without `agent.yaml`, Compose sees the agent as an unknown
container, and `up -d` would restart the backend without the agent setting.
:::

Check it started:

```bash
docker compose -f docker-compose.yaml -f agent.yaml ps agent
```

The status should be `Up`.

## 2. Create an agent config

An agent config says which model the agent uses.

1. In Yew, open **Agent Configs** in the sidebar.
2. Create a config: choose the provider, paste your API key, and enter the
   model name.
3. Optionally, set **max steps**: the most searches and model calls one
   answer may take (1 to 100, default 10). Higher can answer harder
   questions, but costs more per question.

Yew sends the model one short test message when you save. If the key or
model name is wrong, you'll see the error then, not on your first search.

## 3. Ask a question

Search with the agent config selected. The agent's answer appears with the
search results. To use it on every search, set
it as your default in **Settings**.

## Troubleshooting

**The agent config page says "The agent isn't installed".** The backend
doesn't have `AGENT_SERVICE_URL` set, which usually means Yew was started
without `agent.yaml`. Run `up -d` again with both files:

```bash
docker compose -f docker-compose.yaml -f agent.yaml up -d
```

**The agent config page says "The agent isn't responding".** The backend is
set up for the agent, but the agent container isn't answering its health
check. Check that it's running, then read its log:

```bash
docker compose -f docker-compose.yaml -f agent.yaml ps agent
docker compose -f docker-compose.yaml -f agent.yaml logs agent --tail 50
```

The page checks again at most every 30 seconds, so reload it after the agent
is back.

**Searches show an agent error.** Read the agent's log as above. If the agent
can't reach the backend, the log shows connection errors to
`yew-backend:8443/mcp`.

## Removing the agent

Start Yew without `agent.yaml`, and remove the agent container:

```bash
docker compose -f docker-compose.yaml up -d --remove-orphans
```

Your agent configs stay saved, so adding the agent back later picks up where
you left off.

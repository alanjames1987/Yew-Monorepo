---
title: Agent Add-On
sidebar_label: Agent Add-On
---

# Agent Add-On

**Objective:** start the agent container so searches can use [agent configs](/homelab/configs/agent-configs).

**Done when:** the Agent Configs page no longer shows a warning.

## What It Is

The agent runs in its own small container, about 30 MB of memory. It answers a question by running searches through Canknowpy's MCP server and writing an answer from what it finds. It isn't part of the basic install, so you add it with a second Compose file, `agent.yaml`.

## Before You Start

You need a working [Docker install](/homelab/installation/docker).

## 1. Create the Agent File

Save the file below as `agent.yaml`, in the same folder as `docker-compose.yaml`.

```yaml title="agent.yaml"
services:
  agent:
    image: alanjames1987/yewsearch-agent:latest
    restart: unless-stopped
    depends_on:
      - backend
    environment:
      HTTP_PORT: 8600
      # The backend's MCP server, on the internal network.
      MCP_SERVER_URL: http://canknowpy-backend:8443/mcp
    networks:
      canknowpy:
        aliases:
          - canknowpy-agent

  backend:
    environment:
      # Setting this turns the agent on.
      AGENT_SERVICE_URL: http://canknowpy-agent:8600
```

## 2. Start the Agent

Add a second `-f`:

```bash
docker compose -f docker-compose.yaml -f agent.yaml up -d
```

This starts the `agent` container and restarts the backend with `AGENT_SERVICE_URL` set, which is what tells the backend the agent is installed.

:::warning Keep both files on every command
From now on, pass both `-f` flags to every command, including `pull`, `logs` and `down`. Without `agent.yaml`, Compose treats the agent as an unknown container, and `up -d` restarts the backend without the agent setting. If you also use the web crawler, include all three: `-f docker-compose.yaml -f agent.yaml -f crawler.yaml`.
:::

Check it started:

```bash
docker compose -f docker-compose.yaml -f agent.yaml ps agent
```

The status should be `Up`.

If you pinned the backend and frontend to a release, replace `latest` on the agent image in `agent.yaml` with the same release, such as `2026.11.26.0`. See [Updating](/homelab/installation/docker#updating).

## 3. Create an Agent Config

Open **Agent Configs** in Canknowpy and create one. See [Agent Configs](/homelab/configs/agent-configs).

## Troubleshooting

**Agent Configs shows "The agent isn't installed".** The backend doesn't have `AGENT_SERVICE_URL` set, which usually means Canknowpy was started without `agent.yaml`. Run `up -d` again with both files:

```bash
docker compose -f docker-compose.yaml -f agent.yaml up -d
```

**Agent Configs shows "The agent isn't responding".** The backend is set up for the agent, but the agent container isn't answering its health check. Check that it's running, then read its log:

```bash
docker compose -f docker-compose.yaml -f agent.yaml ps agent
docker compose -f docker-compose.yaml -f agent.yaml logs agent --tail 50
```

The page checks again at most every 30 seconds, so reload it after the agent is back.

**The Agent tab shows an error.** Read the agent's log as above. If the agent can't reach the backend, the log shows connection errors to `canknowpy-backend:8443/mcp`.

**Still stuck?** Ask at [answers.canknowpy.com](https://answers.canknowpy.com). It searches these docs with Canknowpy and writes an answer with links to the pages it used.

## Removing the Agent

Start Canknowpy without `agent.yaml`, and remove the agent container:

```bash
docker compose -f docker-compose.yaml up -d --remove-orphans
```

Your agent configs stay saved, so adding the agent back later picks up where you left off.

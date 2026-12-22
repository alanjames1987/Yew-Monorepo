---
title: Embedding Configs
sidebar_label: Embedding Configs
---

import DocVideo from '@site/src/components/DocVideo';

# Embedding Configs

**Objective:** turn on meaning-based (vector) search.

**Done when:** a search with your embedding config selected finds results that match the meaning of your query, not only its words.

## What an Embedding Config Does

Without one, Yew Search finds results by matching the words you typed. An embedding config adds a second kind of search: an embedding model turns your content and your query into vectors, and Yew Search finds content whose meaning is close to the query. Yew Search combines both kinds of result into one list.

An embedding config is optional. Keyword search works on its own, and it's the right choice on modest hardware where you don't want to run a model.

Each config is one embedding model. Yew Search sends it your content in chunks when it indexes, and sends it your query each time you search with that config.

## Before You Start

You need one of these:

- **A local model server**, such as [Ollama](https://ollama.com/), with an embedding model pulled (for example `ollama pull qwen3-embedding:0.6b` or `ollama pull nomic-embed-text`). Ollama isn't part of the Yew Search install, so run it yourself.
- **An API key** for a hosted embedding provider: OpenAI, Voyage AI, Google or Mistral. That provider is sent your content to embed, and bills your key.

## 1. Create the Config

1. Open **Embedding Configs** in the sidebar and click **New Config**.
2. Fill in the form:

| Field | What to enter |
|---|---|
| Organization | Only shown if you're in more than one. The organization the config belongs to: everyone in it can use the config. You need permission to create configs there. |
| Name (optional) | A label for the dropdowns, such as "Qwen3 on Ollama" |
| Provider | `ollama`, `openai`, `voyage`, `google-genai` or `mistralai` |
| Model | The model name, such as `qwen3-embedding:0.6b` |
| Base URL (self-hosted providers) | For Ollama, the address of your Ollama server. For OpenAI, only needed for an OpenAI-compatible server. `google-genai` and `mistralai` ignore it. |
| API Key (hosted providers) | For hosted providers |
| Chunk Size | Characters per chunk. The form starts at `1000`. If you clear the field, Yew Search uses `2000`. |
| Chunk Overlap | Characters each chunk shares with the next. The form starts at `150`. If you clear the field, Yew Search uses `200`. Keep it smaller than Chunk Size. |
| Always Apply | Attach this config to every integration anyone in the config's organization adds from now on. See [Always Apply](#always-apply). |

3. Click **Create**.

Yew Search sends the model one test request when you save. If the provider, model, address or key is wrong, you see the error then, and nothing is saved. On success, Yew Search records the model's vector size and creates a search index for this config.

<DocVideo src="/video/embedding-config.mp4" title="Creating an Ollama embedding config with Always Apply on, then making it the search default" />

:::warning The Base URL is reached from inside Docker
The backend container calls the model server, not your browser. `localhost` in the Base URL means the backend container itself, not your machine. Use your machine's LAN address instead, such as `http://192.168.1.50:11434`, and make sure Ollama listens on that address (set `OLLAMA_HOST=0.0.0.0` for Ollama). If Ollama runs as a service in the same Compose file, its service name works too, such as `http://ollama:11434` in the video above.
:::

### Providers

| Provider | Needs | Notes |
|---|---|---|
| `ollama` | Base URL, model | No API key |
| `openai` | API key, model | Set Base URL for an OpenAI-compatible server, such as LM Studio, vLLM or Azure OpenAI |
| `voyage` | API key, model | Voyage AI, the embedding provider Anthropic recommends |
| `google-genai` | API key, model | |
| `mistralai` | API key, model | |

## 2. Attach It to Your Integrations

A config only covers integrations it's attached to. On the config's card, click **Attach Integrations**, pick the integrations, and click **Continue**. Yew Search warns that attaching reindexes the integration, which may take some time. Click **Attach** to start. You can also attach from an integration's **Search & Embeddings** tab in [My Integrations](/homelab/integrations/my-integrations#search--embeddings).

Attaching starts a reindex that embeds everything the integration has already synced. It runs in the background. A large integration can take hours with a local model. Content synced after that is embedded as it arrives.

### Always Apply

Turn on **Always Apply**, in the New Config form or with the switch on the config's card, and Yew Search attaches the config to every integration anyone in its organization adds from then on, not just yours. You don't need to attach it by hand. More than one config can have Always Apply on, and a new integration gets all of them.

Always Apply only affects integrations added after you turn it on. It doesn't attach the config to integrations you already have; attach those by hand as above. Turning it off doesn't detach the config from anything.

## 3. Search With It

On the [Search](/homelab/search) page, open **Show Advanced Options** and pick your config under **Embedding Model**. Choose **Do not use Vector Search** to turn it off. To use it on every search, click **Set as Search Default** on its card, or pick it in [Settings](/homelab/account/settings). The search default only affects searching. It doesn't attach the config to anything or change what gets indexed.

## Changing a Config

You can rename a config with the pencil icon and turn [Always Apply](#always-apply) on or off, but you can't change its model or chunk size, because everything already indexed was embedded with them. To switch models, create a new config, attach it, and delete the old one when you're happy with the results.

You can attach more than one config to the same integration to compare models side by side.

## Deleting a Config

Click the delete icon on its card. Deleting detaches the config from every integration and deletes its search index and every vector in it. This can't be undone. If it was your search default, the default is cleared.

## Choosing Chunk Size

Chunk size is counted in characters, not tokens. Smaller chunks match short, specific passages better. Larger chunks keep more context together, which suits long documents. The default (1000 characters with 150 overlap) is a reasonable start for email and web pages.

---
title: Rerank Configs
sidebar_label: Rerank Configs
---

import DocVideo from '@site/src/components/DocVideo';

# Rerank Configs

**Objective:** put the most relevant results at the top.

**Done when:** a search with your rerank config selected returns results in a better order.

## What a Rerank Config Does

Yew Search's normal search ranks results by how well the words (and, with an embedding config, the meaning) match. A reranker is a separate model, called a cross-encoder, that reads your query and each result together and scores how relevant the result is. It's slower than normal search but better at judging relevance.

With a rerank config selected, Yew Search takes the top results (the **Candidate Window**, 200 by default), has the reranker score each one, and reorders them. The final order weighs the reranker's score and the normal search score equally. Results beyond the window keep their order.

If the reranker fails or takes longer than 15 seconds, Yew Search shows the results in their normal order, so a broken reranker never breaks search.

**Top N** sets how many of the reranked results are sent to your [summary config](/homelab/configs/summary-configs). The summary uses at most 20, so values above 20 act as 20. Left blank, the summary gets 10. It doesn't shorten the results list.

## Before You Start

You need one of these:

- **A self-hosted [Infinity](https://github.com/michaelfeil/infinity) server** running a reranker model, such as `BAAI/bge-reranker-v2-m3`. Infinity isn't part of the Yew Search install, so run it yourself.
- **An API key** for Cohere, Jina or Voyage AI.

## 1. Create the Config

1. Open **Rerank Configs** in the sidebar and click **New Config**.
2. Fill in the form:

| Field | What to enter |
|---|---|
| Organization | Only shown if you're in more than one. The organization the config belongs to: everyone in it can use the config. You need permission to create configs there. |
| Name (optional) | A label for the dropdowns |
| Provider | `infinity`, `cohere`, `jina` or `voyage` |
| Model | The model name, such as `BAAI/bge-reranker-v2-m3` |
| Base URL (optional) | Required for Infinity: the server's address, such as `http://192.168.1.50:7997`. Leave blank for the hosted providers. |
| API Key | Required for Cohere, Jina and Voyage. Not needed for Infinity. |
| Top N (optional) | How many reranked results go to the summary. The form accepts 1 to 1000, but the summary uses at most 20. Leave blank for 10. |
| Candidate Window | How many top results the reranker scores, from 1 to 1000. Default `200`. Higher is more thorough but slower. Must be at least Top N. |

3. Click **Create**.

Yew Search sends the reranker one test request when you save, so a wrong key, model or address shows an error now.

The Base URL is reached from the backend container, so use your machine's LAN address, not `localhost`.

<DocVideo src="/video/rerank-config.mp4" title="Creating a rerank config on a self-hosted Infinity server, then making it the search default" />

## 2. Search With It

On the [Search](/homelab/search) page, open **Show Advanced Options** and pick your config under **Reranker**. Choose **No Rerank** to turn it off. Changing it after a search runs the search again. To use it on every search, click **Set as Search Default** on its card, or pick it in [Settings](/homelab/account/settings).

<DocVideo src="/video/rerank-search.mp4" title="The same search with no reranker, then with one: pages about flexbox move to the top" />

## Editing and Deleting

Click the edit icon to change a config. Leave **API Key** blank to keep the saved key. Every save sends a new test request, even when you only changed the name. A **Base URL** can't be removed by clearing the field: a blank Base URL keeps the saved one. To stop using a Base URL, create a new config without one and delete the old one.

Deleting a config also deletes its saved key. This can't be undone. If it was your default, the default is cleared.

---
title: Search
sidebar_label: Search
---

import DocVideo from '@site/src/components/DocVideo';

# Search

**Search** is the page Yew Search opens after you log in. Type a query and press Enter, or click the search button.

<DocVideo src="/video/search.mp4" title="A search limited to one integration, with a streamed summary and its cited source" />

## Results

Results show 10 per page. Each result shows its title, its source address, a snippet of its text, and which integration it came from.

Clicking a title opens the original, such as the email in Gmail or the web page, in a new tab. Results that have no web page to open, such as FTP files, open in a side panel inside Yew Search instead.

With no embedding config selected, Yew Search finds results by matching your words. With one selected, it also finds results that match the meaning of your query, and combines both into one list.

## Advanced Options

Click **Show Advanced Options** to pick the configs a search uses. Each dropdown only appears once you've created at least one config of that type.

| Option | What it does | Off setting |
|---|---|---|
| Embedding Model | Adds meaning-based search with this [embedding config](/homelab/configs/embedding-configs) | Do not use Vector Search |
| Summary Model | Writes a summary from the top results with this [summary config](/homelab/configs/summary-configs) | No Summary |
| Reranker | Reorders results with this [rerank config](/homelab/configs/rerank-configs) | No Rerank |
| Citations | Lists the sources that support the summary with this [citation config](/homelab/configs/citation-configs) | No Citations |
| Integrations | Searches only the integrations you pick | All integrations |

Each dropdown starts on your default from [Settings](/homelab/account/settings). Changing a dropdown after you've searched runs the search again with the new choice.

## Summary and Agent

On the first page of results, two tabs can appear above the list:

- **Summary** (once you have a summary config): the summary streams in as soon as the results load. With a citation config selected, a **Sources** list follows it, each source with a percentage showing how strongly it supports the summary.
- **Agent** (once you have an agent config): pick an **Agent Model** and click **Ask an Agent**. It only runs when you click. See [Agent Configs](/homelab/configs/agent-configs#2-ask-a-question).

## Sharing and Coming Back to a Search

Every search is saved. The page address includes the search's id, so refreshing the page or using the back button brings back the same results, summary and agent answer without running them again. Past searches are also listed in [Search History](/homelab/search/search-history).

Clicking **Search** in the sidebar clears the page for a new search.

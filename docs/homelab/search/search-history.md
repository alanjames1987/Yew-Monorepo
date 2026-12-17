---
title: Search History
sidebar_label: Search History
---

import DocVideo from '@site/src/components/DocVideo';

# Search History

**Search History** lists every search you've run, newest first. That includes searches from the Search page and searches that AI tools ran through Yew Search's MCP server.

<DocVideo src="/video/search-history.mp4" title="Filtering to searches from AI tools and opening one" />

## Filters

- **All**: every search.
- **API**: searches from the Yew Search web app or the API.
- **MCP**: searches that AI tools ran through the MCP server, including the [agent](/homelab/configs/agent-configs).

Each row shows the query, when it ran, and its source.

## Search Detail

Click a row to open **Search Detail**. It shows the query, its source and time, the options it ran with (**Query Parameters**), and the **Summary** and **Agent Answer** if it had them.

The page is read-only. To run a search again, type it on the [Search](/homelab/search) page.

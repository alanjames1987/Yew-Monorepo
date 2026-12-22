---
title: Settings
sidebar_label: Settings
---

import DocVideo from '@site/src/components/DocVideo';

# Settings

**Settings** holds your **Search Defaults**: the default config for each stage of search. Defaults pre-select the dropdowns on the [Search](/homelab/search) page, and you can still change them on any search.

Search defaults only affect searching. They don't change what gets indexed. To choose which embedding configs index an integration's content, attach them to it, or turn on [Always Apply](/homelab/configs/embedding-configs#always-apply) so every new integration in your organization gets them automatically.

<DocVideo src="/video/search-defaults.mp4" title="Changing the default embedding config and turning off the citation default" />

| Setting | What it pre-selects |
|---|---|
| Embedding | The [embedding config](/homelab/configs/embedding-configs) a search uses for meaning-based search |
| Summary | The [summary config](/homelab/configs/summary-configs) that writes the summary |
| Agent | The [agent config](/homelab/configs/agent-configs) on the Agent tab |
| Rerank | The [rerank config](/homelab/configs/rerank-configs) that reorders results |
| Citation | The [citation config](/homelab/configs/citation-configs) that picks the cited sources |

Choose **None** to leave a stage without a default. Changes save as soon as you pick. There's no Save button.

You can also set a search default from a config's own page with **Set as Search Default**. The search default config has a yellow star. Deleting a config that's your default clears that default.

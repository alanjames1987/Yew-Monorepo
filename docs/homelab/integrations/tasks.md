---
title: Tasks
sidebar_label: Tasks
---

import DocVideo from '@site/src/components/DocVideo';

# Tasks

Each sync is made of small tasks: list what's new, download one email, crawl one page, and so on. **Tasks** shows them as they run, so you can see what Yew Search is doing and why something failed.

<DocVideo src="/video/tasks.mp4" title="Showing finished tasks and opening one to see its details" />

## Filters

- **Active** (the default): tasks that are queued or running now.
- **History**: tasks that have finished or failed.
- **All**: both.
- **Integration**: show only the tasks for the integrations you pick. You can pick several. **Clear** removes the filter.

You can show 10, 25, 50 or 100 tasks per page.

The page doesn't refresh on its own. Reload it, or change a filter, to see the latest tasks.

## Columns

| Column | What it shows |
|---|---|
| Status | `queued`, `active`, `completed` or `failed` |
| Integration | The integration type, such as `gmail` or `crawler` |
| Type | What the task does, shown by its internal name, such as `getEmailList`, `downloadEmail`, `crawlPage`, `listDirectory`, `downloadFile`, `listEvents` or `downloadSubtitle` |
| Queued | When it was added to the queue |
| Finished | When it finished |
| Outputs | How many items it produced |

Click a row to open **Task Detail**. It adds when the task started, how many follow-up tasks it created, how many attempts it took (a failed task is tried up to 3 times), the **Error** if it failed, and the **Task Payload** it ran with.

The page is read-only. You can't retry or cancel a task from here. To fetch again, use **Sync now** or **Resync** on the integration's page in [My Integrations](/homelab/integrations/my-integrations).

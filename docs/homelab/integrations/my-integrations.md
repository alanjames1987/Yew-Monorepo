---
title: My Integrations
sidebar_label: My Integrations
---

import DocVideo from '@site/src/components/DocVideo';

# My Integrations

**My Integrations** (the page is titled **User Integrations**) lists the integrations you've added. Each one shows its status:

| Status | Meaning |
|---|---|
| ✓ Active | Syncing on its schedule |
| ⏸ Paused | You paused it, so it doesn't sync |
| ⚠ Needs re-auth | The sign-in expired or was revoked. Click **Re-authenticate** to sign in again. |
| ✗ Error | A sync task failed and couldn't be retried. Check [Tasks](/homelab/integrations/tasks) for the error. The integration keeps syncing on its schedule, and goes back to ✓ Active after the next successful sync. |

From the list you can:

- **Rename** an integration with the pencil icon. Press Enter to save, or Escape to cancel. Saving an empty name goes back to the default.
- Open it with **View Details**. When the status is ⚠ Needs re-auth, this button is **Re-authenticate** instead.
- Delete it with **Remove Integration**. This also deletes everything Yew Search synced from it, and can't be undone.

## The Integration Page

**View Details** opens the integration's own page. The buttons at the top:

- **Active / Paused**: pause or resume syncing.
- **Sync now**: check the source for new content now, instead of waiting for the next scheduled sync. It only fetches what's new.
- **Resync**: fetch everything from the source again, even items Yew Search already has. This can take a long time on a large source.
- **Edit Settings**: change the fields you entered when you added it, then click **Update Settings**. Saved passwords and keys aren't shown. Leave them blank to keep the current value. Gmail and Google Calendar have no fields to change here, only the link to sign in to Google again.

Below the buttons are three tabs, and a **Recent Content** list of the latest items Yew Search synced.

<DocVideo src="/video/my-integrations.mp4" title="Changing how often an integration syncs, then attaching a second embedding config, which starts a reindex" />

### Details

**Total Items** synced, the **Integration Domain** (the integration's type, such as `gmail` or `crawler`) and when it was **Created**.

### Sync Settings

**Check for new content every** sets how often Yew Search syncs, from 5 to 1440 minutes (24 hours). The default is 15 minutes. A new integration's first sync starts within a minute of adding it. The presets set common values: **Realtime (5 min)**, **Frequent (15 min)**, **Hourly** and **Daily**. Click **Update** to save.

**Next check** and **Last check** show when it runs next and when it last ran.

### Search & Embeddings

Shows which [embedding configs](/homelab/configs/embedding-configs) are attached. An integration's content only shows up in meaning-based (vector) search once an embedding config is attached to it. Keyword search works without one.

- **Attach Embedding Config** (or **Attach Another**): pick one or more configs. Attaching starts a reindex, which embeds everything already synced. That runs in the background and can take a while.
- **Reindex**: embed this integration's synced content again, without fetching anything from the source. Use it after you change an embedding config.

New content is embedded with every attached config as it syncs.

Embedding configs with [Always Apply](/homelab/configs/embedding-configs#always-apply) turned on are attached to a new integration automatically when you add it.

There's no button to detach a config from one integration. Deleting the config on [Embedding Configs](/homelab/configs/embedding-configs) detaches it from every integration.

## Updates and Deletes

When an item changes at the source, the next sync that fetches it again replaces Yew Search's copy, including its embeddings. When an item is removed at the source, Yew Search removes it from search once the integration notices. What each integration notices, and when, is listed on each integration's page, linked from [Browse Integrations](/homelab/integrations/browse-integrations#available-integrations).
